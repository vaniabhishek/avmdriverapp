import { Router } from 'express';
import ExcelJS from 'exceljs';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, toIstParts } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';

function parseDateRange(query: Record<string, unknown>): { fromDate: string; toDate: string } {
  const nowIst = toIstParts(new Date());
  const firstOfMonth = `${nowIst.isoDate.slice(0, 7)}-01`;
  const fromDate = typeof query.fromDate === 'string' && query.fromDate ? query.fromDate : firstOfMonth;
  const toDate = typeof query.toDate === 'string' && query.toDate ? query.toDate : nowIst.isoDate;
  return { fromDate, toDate };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export function createReportsRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.get('/dashboard', requireAdmin, async (_req, res, next) => {
    try {
      const nowIst = toIstParts(new Date());
      const monthStart = `${nowIst.isoDate.slice(0, 7)}-01`;

      const [
        fleetCounts,
        driverCount,
        todayStats,
        monthlyStats,
        flaggedCount,
        monthlySeries,
        vehicleExpenses,
        entriesOverTime,
        recentRecords,
        recentFlagged,
        recentAudit,
      ] = await Promise.all([
        db.query<{ total_vehicles: string; active_vehicles: string }>(
          `SELECT COUNT(*)::text AS total_vehicles,
                  COUNT(*) FILTER (WHERE status = 'ACTIVE')::text AS active_vehicles
           FROM vehicles`
        ),
        db.query<{ total_drivers: string }>(
          "SELECT COUNT(*)::text AS total_drivers FROM drivers WHERE status = 'ACTIVE'"
        ),
        db.query<{ today_entries: string }>(
          `SELECT COUNT(*)::text AS today_entries
           FROM fuel_records
           WHERE fuel_date_ist = $1::date AND record_status <> 'CANCELLED'`,
          [nowIst.isoDate]
        ),
        db.query<{ monthly_expense: string; monthly_litres: string }>(
          `SELECT COALESCE(SUM(fuel_amount_inr), 0)::text AS monthly_expense,
                  COALESCE(SUM(fuel_quantity_litres), 0)::text AS monthly_litres
           FROM fuel_records
           WHERE fuel_date_ist >= $1::date AND record_status <> 'CANCELLED'`,
          [monthStart]
        ),
        db.query<{ flagged_count: string }>(
          "SELECT COUNT(*)::text AS flagged_count FROM anomaly_flags WHERE resolution_status = 'OPEN'"
        ),
        db.query<{ month_label: string; total_amount: string; total_litres: string }>(
          `SELECT TO_CHAR(fuel_date_ist, 'YYYY-MM') AS month_label,
                  COALESCE(SUM(fuel_amount_inr), 0)::text AS total_amount,
                  COALESCE(SUM(fuel_quantity_litres), 0)::text AS total_litres
           FROM fuel_records
           WHERE record_status <> 'CANCELLED'
             AND fuel_date_ist >= (CURRENT_DATE - INTERVAL '6 months')
           GROUP BY TO_CHAR(fuel_date_ist, 'YYYY-MM')
           ORDER BY month_label ASC`
        ),
        db.query<{
          vehicle_id: string;
          vehicle_name: string;
          total_amount: string;
          total_litres: string;
          tx_count: string;
        }>(
          `SELECT v.id AS vehicle_id, v.vehicle_name,
                  COALESCE(SUM(fr.fuel_amount_inr), 0)::text AS total_amount,
                  COALESCE(SUM(fr.fuel_quantity_litres), 0)::text AS total_litres,
                  COUNT(fr.id)::text AS tx_count
           FROM vehicles v
           LEFT JOIN fuel_records fr
             ON fr.vehicle_id = v.id
            AND fr.fuel_date_ist >= $1::date
            AND fr.record_status <> 'CANCELLED'
           WHERE v.status = 'ACTIVE'
           GROUP BY v.id, v.vehicle_name, v.display_order
           ORDER BY v.display_order ASC, v.vehicle_name ASC`,
          [monthStart]
        ),
        db.query<{ day_iso: string; entry_count: string }>(
          `SELECT fuel_date_ist::text AS day_iso, COUNT(*)::text AS entry_count
           FROM fuel_records
           WHERE record_status <> 'CANCELLED'
             AND fuel_date_ist >= ($1::date - INTERVAL '14 days')
           GROUP BY fuel_date_ist
           ORDER BY fuel_date_ist ASC`,
          [nowIst.isoDate]
        ),
        db.query<{
          id: string;
          transaction_code: string;
          vehicle_name: string;
          driver_name: string;
          fuel_date_ist: string;
          fuel_quantity_litres: string;
          fuel_amount_inr: string;
          is_flagged: boolean;
        }>(
          `SELECT fr.id, fr.transaction_code, v.vehicle_name, d.full_name AS driver_name,
                  fr.fuel_date_ist::text, fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text, fr.is_flagged
           FROM fuel_records fr
           JOIN vehicles v ON v.id = fr.vehicle_id
           JOIN drivers d ON d.id = fr.driver_id
           ORDER BY fr.created_at DESC
           LIMIT 6`
        ),
        db.query(
          `SELECT af.id, af.display_label, af.description, fr.transaction_code, v.vehicle_name, af.created_at
           FROM anomaly_flags af
           JOIN fuel_records fr ON fr.id = af.fuel_record_id
           JOIN vehicles v ON v.id = fr.vehicle_id
           WHERE af.resolution_status = 'OPEN'
           ORDER BY af.created_at DESC
           LIMIT 5`
        ),
        db.query(
          `SELECT id, actor_label, action, entity_type, created_at
           FROM audit_logs
           ORDER BY created_at DESC
           LIMIT 6`
        ),
      ]);

      res.json({
        success: true,
        data: {
          kpis: {
            totalVehicles: Number(fleetCounts.rows[0]?.total_vehicles ?? 0),
            activeVehicles: Number(fleetCounts.rows[0]?.active_vehicles ?? 0),
            totalDrivers: Number(driverCount.rows[0]?.total_drivers ?? 0),
            todaysEntries: Number(todayStats.rows[0]?.today_entries ?? 0),
            monthlyFuelExpensesInr: Number(monthlyStats.rows[0]?.monthly_expense ?? 0),
            totalFuelLitres: Number(monthlyStats.rows[0]?.monthly_litres ?? 0),
            flaggedTransactions: Number(flaggedCount.rows[0]?.flagged_count ?? 0),
          },
          charts: {
            monthlyExpenses: monthlySeries.rows.map((r) => ({
              month: r.month_label,
              amountInr: Number(r.total_amount),
              litres: Number(r.total_litres),
            })),
            vehicleExpenses: vehicleExpenses.rows.map((r) => ({
              vehicleId: r.vehicle_id,
              vehicleName: r.vehicle_name,
              amountInr: Number(r.total_amount),
              litres: Number(r.total_litres),
              transactions: Number(r.tx_count),
            })),
            entriesOverTime: entriesOverTime.rows.map((r) => ({
              dateDisplay: formatIsoDateToDisplay(r.day_iso),
              count: Number(r.entry_count),
            })),
          },
          sections: {
            recentTransactions: recentRecords.rows.map((r) => ({
              ...r,
              fuelDateDisplay: formatIsoDateToDisplay(r.fuel_date_ist),
            })),
            flaggedTransactions: recentFlagged.rows,
            vehicleSummaries: vehicleExpenses.rows,
            recentAdminActivity: recentAudit.rows,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Report 1 & 3: Vehicle-wise Fuel Expense & Consumption
  router.get('/vehicle-expenses', requireAdmin, async (req, res, next) => {
    try {
      const { fromDate, toDate } = parseDateRange(req.query);
      const result = await db.query<{
        vehicle_id: string;
        vehicle_name: string;
        vehicle_number: string | null;
        vehicle_category: string;
        total_litres: string;
        total_amount_inr: string;
        transaction_count: string;
        min_odometer: number | null;
        max_odometer: number | null;
      }>(
        `SELECT v.id AS vehicle_id, v.vehicle_name, v.vehicle_number, v.vehicle_category,
                COALESCE(SUM(fr.fuel_quantity_litres), 0)::text AS total_litres,
                COALESCE(SUM(fr.fuel_amount_inr), 0)::text AS total_amount_inr,
                COUNT(fr.id)::text AS transaction_count,
                MIN(fr.odometer_km) AS min_odometer,
                MAX(fr.odometer_km) AS max_odometer
         FROM vehicles v
         LEFT JOIN fuel_records fr
           ON fr.vehicle_id = v.id
          AND fr.fuel_date_ist BETWEEN $1::date AND $2::date
          AND fr.record_status <> 'CANCELLED'
         GROUP BY v.id, v.vehicle_name, v.vehicle_number, v.vehicle_category, v.display_order
         ORDER BY v.display_order ASC, v.vehicle_name ASC`,
        [fromDate, toDate]
      );

      res.json({
        success: true,
        data: {
          period: {
            fromDate: formatIsoDateToDisplay(fromDate),
            toDate: formatIsoDateToDisplay(toDate),
          },
          rows: result.rows.map((r) => ({
            vehicleId: r.vehicle_id,
            vehicleName: r.vehicle_name,
            vehicleNumber: r.vehicle_number,
            vehicleCategory: r.vehicle_category,
            totalLitres: Number(r.total_litres),
            totalAmountInr: Number(r.total_amount_inr),
            transactionCount: Number(r.transaction_count),
            minOdometerKm: r.min_odometer,
            maxOdometerKm: r.max_odometer,
            distanceTravelledKm:
              r.min_odometer !== null && r.max_odometer !== null && r.max_odometer >= r.min_odometer
                ? r.max_odometer - r.min_odometer
                : null,
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Report 2: Monthly Fuel Expense
  router.get('/monthly-expenses', requireAdmin, async (_req, res, next) => {
    try {
      const result = await db.query<{
        month_key: string;
        total_litres: string;
        total_amount_inr: string;
        transaction_count: string;
      }>(
        `SELECT TO_CHAR(fuel_date_ist, 'YYYY-MM') AS month_key,
                COALESCE(SUM(fuel_quantity_litres), 0)::text AS total_litres,
                COALESCE(SUM(fuel_amount_inr), 0)::text AS total_amount_inr,
                COUNT(*)::text AS transaction_count
         FROM fuel_records
         WHERE record_status <> 'CANCELLED'
         GROUP BY TO_CHAR(fuel_date_ist, 'YYYY-MM')
         ORDER BY month_key DESC
         LIMIT 24`
      );
      res.json({
        success: true,
        data: result.rows.map((r) => ({
          month: r.month_key,
          totalLitres: Number(r.total_litres),
          totalAmountInr: Number(r.total_amount_inr),
          transactionCount: Number(r.transaction_count),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Report 3 alias: Vehicle-wise Consumption
  router.get('/vehicle-consumption', requireAdmin, async (req, res, next) => {
    req.url = '/vehicle-expenses';
    next();
  });

  // Report 4: Driver-wise Fuel Records
  router.get('/driver-records', requireAdmin, async (req, res, next) => {
    try {
      const { fromDate, toDate } = parseDateRange(req.query);
      const result = await db.query<{
        driver_id: string;
        driver_name: string;
        assigned_vehicle_name: string | null;
        total_entries: string;
        total_litres: string;
        total_amount_inr: string;
      }>(
        `SELECT d.id AS driver_id, d.full_name AS driver_name,
                v.vehicle_name AS assigned_vehicle_name,
                COUNT(fr.id)::text AS total_entries,
                COALESCE(SUM(fr.fuel_quantity_litres), 0)::text AS total_litres,
                COALESCE(SUM(fr.fuel_amount_inr), 0)::text AS total_amount_inr
         FROM drivers d
         LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
         LEFT JOIN fuel_records fr
           ON fr.driver_id = d.id
          AND fr.fuel_date_ist BETWEEN $1::date AND $2::date
          AND fr.record_status <> 'CANCELLED'
         GROUP BY d.id, d.full_name, v.vehicle_name
         ORDER BY d.full_name ASC`,
        [fromDate, toDate]
      );
      res.json({
        success: true,
        data: {
          period: {
            fromDate: formatIsoDateToDisplay(fromDate),
            toDate: formatIsoDateToDisplay(toDate),
          },
          rows: result.rows.map((r) => ({
            driverId: r.driver_id,
            driverName: r.driver_name,
            assignedVehicleName: r.assigned_vehicle_name,
            totalEntries: Number(r.total_entries),
            totalLitres: Number(r.total_litres),
            totalAmountInr: Number(r.total_amount_inr),
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Report 5 & 6: Fuel Efficiency & Cost per KM (with strict sufficiency guard)
  router.get('/fuel-efficiency', requireAdmin, async (req, res, next) => {
    try {
      const { fromDate, toDate } = parseDateRange(req.query);
      const result = await db.query<{
        vehicle_id: string;
        vehicle_name: string;
        entry_count: string;
        valid_distance_km: string;
        consumed_litres_for_intervals: string;
        expense_for_intervals: string;
      }>(
        `SELECT v.id AS vehicle_id, v.vehicle_name,
                COUNT(fr.id)::text AS entry_count,
                COALESCE(SUM(CASE WHEN fr.distance_travelled_km > 0 THEN fr.distance_travelled_km ELSE 0 END), 0)::text AS valid_distance_km,
                COALESCE(SUM(CASE WHEN fr.distance_travelled_km > 0 THEN fr.fuel_quantity_litres ELSE 0 END), 0)::text AS consumed_litres_for_intervals,
                COALESCE(SUM(CASE WHEN fr.distance_travelled_km > 0 THEN fr.fuel_amount_inr ELSE 0 END), 0)::text AS expense_for_intervals
         FROM vehicles v
         LEFT JOIN fuel_records fr
           ON fr.vehicle_id = v.id
          AND fr.fuel_date_ist BETWEEN $1::date AND $2::date
          AND fr.record_status <> 'CANCELLED'
         GROUP BY v.id, v.vehicle_name, v.display_order
         ORDER BY v.display_order ASC, v.vehicle_name ASC`,
        [fromDate, toDate]
      );

      res.json({
        success: true,
        data: {
          efficiencyDisclaimer:
            'Fuel efficiency and cost per km are indicative estimates based on recorded odometer intervals. Values are withheld when sequential data is insufficient and may vary if refills are not full-tank-to-full-tank.',
          period: {
            fromDate: formatIsoDateToDisplay(fromDate),
            toDate: formatIsoDateToDisplay(toDate),
          },
          rows: result.rows.map((r) => {
            const entries = Number(r.entry_count);
            const distance = Number(r.valid_distance_km);
            const litres = Number(r.consumed_litres_for_intervals);
            const expense = Number(r.expense_for_intervals);
            const sufficient = entries >= 2 && distance > 0 && litres > 0;

            return {
              vehicleId: r.vehicle_id,
              vehicleName: r.vehicle_name,
              entryCount: entries,
              distanceTravelledKm: sufficient ? distance : null,
              fuelConsumedLitres: sufficient ? litres : null,
              fuelEfficiencyKmPerLitre: sufficient ? Number((distance / litres).toFixed(2)) : null,
              costPerKmInr: sufficient ? Number((expense / distance).toFixed(2)) : null,
              dataSufficiencyStatus: sufficient ? 'SUFFICIENT' : 'INSUFFICIENT_DATA',
            };
          }),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Report 7: Anomaly Report
  router.get('/anomalies', requireAdmin, async (req, res, next) => {
    try {
      const { fromDate, toDate } = parseDateRange(req.query);
      const result = await db.query(
        `SELECT af.id, af.rule_code, af.display_label, af.description, af.resolution_status,
                af.review_remarks, af.reviewed_at, af.created_at,
                fr.transaction_code, fr.fuel_date_ist::text, v.vehicle_name, d.full_name AS driver_name
         FROM anomaly_flags af
         JOIN fuel_records fr ON fr.id = af.fuel_record_id
         JOIN vehicles v ON v.id = fr.vehicle_id
         JOIN drivers d ON d.id = fr.driver_id
         WHERE fr.fuel_date_ist BETWEEN $1::date AND $2::date
         ORDER BY af.created_at DESC`,
        [fromDate, toDate]
      );
      res.json({ success: true, data: result.rows });
    } catch (err) {
      next(err);
    }
  });

  // Export CSV / Excel-compatible CSV (UTF-8 BOM) / XLSX
  router.get('/export', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const format = String(req.query.format ?? 'csv').toLowerCase();
      const reportType = String(req.query.reportType ?? 'fuel_records').toLowerCase();
      const { fromDate, toDate } = parseDateRange(req.query);

      if (!['csv', 'csv_excel', 'xlsx'].includes(format)) {
        throw new AppError(400, 'INVALID_EXPORT_FORMAT', 'Supported export formats: csv, csv_excel, xlsx.');
      }

      let headers: string[] = [];
      let rows: Array<Array<unknown>> = [];
      let sheetTitle = 'Report';

      if (reportType === 'vehicle_expenses') {
        sheetTitle = 'Vehicle Fuel Expenses';
        headers = ['Vehicle', 'Vehicle Number', 'Category', 'Transactions', 'Total Litres', 'Total Expense (INR)'];
        const q = await db.query<{
          vehicle_name: string;
          vehicle_number: string | null;
          vehicle_category: string;
          tx_count: string;
          total_litres: string;
          total_amount: string;
        }>(
          `SELECT v.vehicle_name, v.vehicle_number, v.vehicle_category,
                  COUNT(fr.id)::text AS tx_count,
                  COALESCE(SUM(fr.fuel_quantity_litres), 0)::text AS total_litres,
                  COALESCE(SUM(fr.fuel_amount_inr), 0)::text AS total_amount
           FROM vehicles v
           LEFT JOIN fuel_records fr
             ON fr.vehicle_id = v.id
            AND fr.fuel_date_ist BETWEEN $1::date AND $2::date
            AND fr.record_status <> 'CANCELLED'
           GROUP BY v.id, v.vehicle_name, v.vehicle_number, v.vehicle_category, v.display_order
           ORDER BY v.display_order ASC, v.vehicle_name ASC`,
          [fromDate, toDate]
        );
        rows = q.rows.map((r) => [
          r.vehicle_name,
          r.vehicle_number ?? '',
          r.vehicle_category,
          Number(r.tx_count),
          Number(r.total_litres),
          Number(r.total_amount),
        ]);
      } else {
        sheetTitle = 'Fuel Records';
        headers = [
          'Transaction ID',
          'Date (IST)',
          'Time (IST)',
          'Vehicle',
          'Driver',
          'Odometer (KM)',
          'Previous Odometer (KM)',
          'Distance (KM)',
          'Quantity (L)',
          'Amount (INR)',
          'Status',
          'Flagged',
          'Remarks',
        ];
        const q = await db.query<{
          transaction_code: string;
          fuel_date_ist: string;
          fuel_time_ist: string;
          vehicle_name: string;
          driver_name: string;
          odometer_km: number;
          previous_odometer_km: number | null;
          distance_travelled_km: number | null;
          fuel_quantity_litres: string;
          fuel_amount_inr: string;
          record_status: string;
          is_flagged: boolean;
          remarks: string | null;
        }>(
          `SELECT fr.transaction_code, fr.fuel_date_ist::text, fr.fuel_time_ist::text,
                  v.vehicle_name, d.full_name AS driver_name,
                  fr.odometer_km, fr.previous_odometer_km, fr.distance_travelled_km,
                  fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text,
                  fr.record_status, fr.is_flagged, fr.remarks
           FROM fuel_records fr
           JOIN vehicles v ON v.id = fr.vehicle_id
           JOIN drivers d ON d.id = fr.driver_id
           WHERE fr.fuel_date_ist BETWEEN $1::date AND $2::date
           ORDER BY fr.captured_at DESC`,
          [fromDate, toDate]
        );
        rows = q.rows.map((r) => [
          r.transaction_code,
          formatIsoDateToDisplay(r.fuel_date_ist),
          r.fuel_time_ist,
          r.vehicle_name,
          r.driver_name,
          r.odometer_km,
          r.previous_odometer_km ?? '',
          r.distance_travelled_km ?? '',
          Number(r.fuel_quantity_litres),
          Number(r.fuel_amount_inr),
          r.record_status,
          r.is_flagged ? 'YES' : 'NO',
          r.remarks ?? '',
        ]);
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'REPORT_EXPORTED',
        entityType: 'report',
        entityId: reportType,
        newValues: { format, fromDate, toDate, rowCount: rows.length },
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      const filenameBase = `anshul-drive-${reportType}-${fromDate}-to-${toDate}`;

      if (format === 'xlsx') {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet(sheetTitle);
        sheet.addRow(headers);
        for (const r of rows) {
          sheet.addRow(r);
        }
        sheet.getRow(1).font = { bold: true };
        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
        res.send(Buffer.from(buffer));
        return;
      }

      const csv = buildCsv(headers, rows);
      const payload = format === 'csv_excel' ? `\uFEFF${csv}` : csv;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
      res.send(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
