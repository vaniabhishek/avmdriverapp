import { Router } from 'express';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, toIstParts } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import {
  computeBusReportSummary,
  computeFuelMetrics,
  loadWorkingDayCalendarConfig,
} from '../fuel-records/fuelCalculation.service.js';
import {
  buildExportCsvBuffer,
  buildExportPdfBuffer,
  buildExportXlsxBuffer,
  type ExportTablePayload,
} from './reportExport.service.js';

function parseDateRange(query: Record<string, unknown>): { fromDate: string; toDate: string } {
  const nowIst = toIstParts(new Date());
  const firstOfMonth = `${nowIst.isoDate.slice(0, 7)}-01`;
  const fromDate = typeof query.fromDate === 'string' && query.fromDate ? query.fromDate : firstOfMonth;
  const toDate = typeof query.toDate === 'string' && query.toDate ? query.toDate : nowIst.isoDate;

  if (fromDate > toDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'From Date cannot be later than To Date.');
  }
  return { fromDate, toDate };
}

async function generateBusWiseReportData(
  db: DbClient,
  vehicleId: string,
  fromDate: string,
  toDate: string
) {
  const vehicleRes = await db.query<{
    id: string;
    vehicle_name: string;
    vehicle_number: string | null;
    vehicle_category: string;
  }>('SELECT id, vehicle_name, vehicle_number, vehicle_category FROM vehicles WHERE id = $1', [vehicleId]);
  const vehicle = vehicleRes.rows[0];
  if (!vehicle) {
    throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found.');
  }

  // Retrieve immediately preceding valid entry before fromDate strictly as calculation reference
  const prevRefRes = await db.query<{
    fuel_date_ist: string;
    odometer_km: number;
  }>(
    `SELECT fuel_date_ist::text, odometer_km
     FROM fuel_records
     WHERE vehicle_id = $1
       AND record_status <> 'CANCELLED'
       AND fuel_date_ist < $2::date
     ORDER BY fuel_date_ist DESC, fuel_time_ist DESC, captured_at DESC, created_at DESC
     LIMIT 1`,
    [vehicleId, fromDate]
  );

  const inRangeRes = await db.query<{
    id: string;
    transaction_code: string;
    fuel_date_ist: string;
    fuel_time_ist: string;
    odometer_km: number;
    fuel_quantity_litres: string;
    fuel_amount_inr: string;
    record_status: string;
    is_flagged: boolean;
  }>(
    `SELECT id, transaction_code, fuel_date_ist::text, fuel_time_ist::text,
            odometer_km, fuel_quantity_litres::text, fuel_amount_inr::text,
            record_status, is_flagged
     FROM fuel_records
     WHERE vehicle_id = $1
       AND record_status <> 'CANCELLED'
       AND fuel_date_ist BETWEEN $2::date AND $3::date
     ORDER BY fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC`,
    [vehicleId, fromDate, toDate]
  );

  const calendarConfig = await loadWorkingDayCalendarConfig(db);

  let prevOdo =
    prevRefRes.rows[0]?.odometer_km !== undefined && prevRefRes.rows[0]?.odometer_km !== null
      ? Number(prevRefRes.rows[0].odometer_km)
      : null;
  let prevDate = prevRefRes.rows[0]?.fuel_date_ist ?? null;

  const rows = inRangeRes.rows.map((row, idx) => {
    const currentOdo = Number(row.odometer_km);
    const litres = Number(row.fuel_quantity_litres);
    const amount = Number(row.fuel_amount_inr);
    const metrics = computeFuelMetrics({
      currentOdometerKm: currentOdo,
      currentDateIso: row.fuel_date_ist,
      currentLitres: litres,
      previousOdometerKm: prevOdo,
      previousDateIso: prevDate,
      vehicleId,
      calendar: calendarConfig,
    });

    const isMileageEligible =
      metrics.previousOdometerKm !== null &&
      metrics.distanceTravelledKm !== null &&
      metrics.distanceTravelledKm > 0;

    prevOdo = currentOdo;
    prevDate = row.fuel_date_ist;

    return {
      sNo: idx + 1,
      id: row.id,
      transactionCode: row.transaction_code,
      dateIso: row.fuel_date_ist,
      dateDisplay: formatIsoDateToDisplay(row.fuel_date_ist),
      gapDays: metrics.gapDays,
      gapBreakdown: metrics.gapBreakdown,
      previousReadingKm: metrics.previousOdometerKm,
      currentReadingKm: currentOdo,
      kilometres: metrics.distanceTravelledKm,
      fuelLitres: litres,
      averageKmPerLitre: metrics.mileageKmPerLitre,
      amountInr: amount,
      recordStatus: row.record_status,
      isFlagged: row.is_flagged,
      isMileageEligible,
    };
  });

  const summary = computeBusReportSummary(rows);

  return {
    vehicle: {
      id: vehicle.id,
      vehicleName: vehicle.vehicle_name,
      vehicleNumber: vehicle.vehicle_number,
      vehicleCategory: vehicle.vehicle_category,
    },
    period: {
      fromDateIso: fromDate,
      toDateIso: toDate,
      fromDateDisplay: formatIsoDateToDisplay(fromDate),
      toDateDisplay: formatIsoDateToDisplay(toDate),
    },
    summary,
    rows,
  };
}

async function generateMonthlyReportData(db: DbClient, month: number, year: number) {
  if (month < 1 || month > 12 || year < 2000 || year > 2100) {
    throw new AppError(400, 'INVALID_MONTH_YEAR', 'Provide valid month (1-12) and year.');
  }

  const monthStr = String(month).padStart(2, '0');
  const monthStart = `${year}-${monthStr}-01`;

  const result = await db.query<{
    vehicle_id: string;
    vehicle_name: string;
    vehicle_number: string | null;
    vehicle_category: string;
    status: string;
    total_litres: string;
    total_amount_inr: string;
  }>(
    `SELECT v.id AS vehicle_id, v.vehicle_name, v.vehicle_number, v.vehicle_category, v.status,
            COALESCE(SUM(fr.fuel_quantity_litres), 0)::text AS total_litres,
            COALESCE(SUM(fr.fuel_amount_inr), 0)::text AS total_amount_inr
     FROM vehicles v
     LEFT JOIN fuel_records fr
       ON fr.vehicle_id = v.id
      AND fr.fuel_date_ist >= $1::date
      AND fr.fuel_date_ist < ($1::date + INTERVAL '1 month')
      AND fr.record_status <> 'CANCELLED'
     GROUP BY v.id, v.vehicle_name, v.vehicle_number, v.vehicle_category, v.status, v.display_order
     HAVING v.status = 'ACTIVE' OR COUNT(fr.id) > 0
     ORDER BY v.display_order ASC, v.vehicle_name ASC`,
    [monthStart]
  );

  let grandTotalLitres = 0;
  let grandTotalAmountInr = 0;

  const rows = result.rows.map((r, idx) => {
    const litres = Number(r.total_litres);
    const amount = Number(r.total_amount_inr);
    grandTotalLitres += litres;
    grandTotalAmountInr += amount;
    return {
      sNo: idx + 1,
      vehicleId: r.vehicle_id,
      vehicleName: r.vehicle_name,
      vehicleNumber: r.vehicle_number,
      vehicleCategory: r.vehicle_category,
      totalLitres: Number(litres.toFixed(2)),
      totalAmountInr: Number(amount.toFixed(2)),
    };
  });

  return {
    month,
    year,
    grandTotalLitres: Number(grandTotalLitres.toFixed(2)),
    grandTotalAmountInr: Number(grandTotalAmountInr.toFixed(2)),
    rows,
  };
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
           WHERE fr.record_status <> 'CANCELLED'
           ORDER BY fr.fuel_date_ist DESC, fr.fuel_time_ist DESC, fr.created_at DESC
           LIMIT 6`
        ),
        db.query(
          `SELECT af.id, af.display_label, af.description, fr.transaction_code, v.vehicle_name, af.created_at
           FROM anomaly_flags af
           JOIN fuel_records fr ON fr.id = af.fuel_record_id
           JOIN vehicles v ON v.id = fr.vehicle_id
           WHERE af.resolution_status = 'OPEN' AND fr.record_status <> 'CANCELLED'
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

  // Redesigned Report A: Bus-wise Report
  router.get('/bus-wise', requireAdmin, async (req, res, next) => {
    try {
      const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : '';
      if (!vehicleId) {
        throw new AppError(400, 'VEHICLE_ID_REQUIRED', 'Please select a vehicle.');
      }
      const { fromDate, toDate } = parseDateRange(req.query);
      const data = await generateBusWiseReportData(db, vehicleId, fromDate, toDate);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  // Redesigned Report B: Monthly Report
  router.get('/monthly', requireAdmin, async (req, res, next) => {
    try {
      const nowIst = toIstParts(new Date());
      const defaultMonth = Number(nowIst.isoDate.slice(5, 7));
      const defaultYear = Number(nowIst.isoDate.slice(0, 4));
      const month = Number(req.query.month ?? defaultMonth);
      const year = Number(req.query.year ?? defaultYear);
      const data = await generateMonthlyReportData(db, month, year);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  // Unified Export: PDF, Excel (.xlsx), and CSV (supporting English & Hindi)
  router.get('/export', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const format = String(req.query.format ?? 'pdf').toLowerCase();
      const reportType = String(req.query.reportType ?? 'monthly').toLowerCase();
      const lang: 'en' | 'hi' = req.query.lang === 'hi' ? 'hi' : 'en';

      if (!['pdf', 'xlsx', 'csv'].includes(format)) {
        throw new AppError(400, 'INVALID_EXPORT_FORMAT', 'Supported export formats: pdf, xlsx, csv.');
      }

      const nowIst = toIstParts(new Date());
      const generatedDateLabel =
        lang === 'hi'
          ? `रिपोर्ट जनरेशन दिनांक: ${nowIst.displayDate} ${nowIst.displayTime}`
          : `Report Generated: ${nowIst.displayDate} ${nowIst.displayTime}`;

      let exportPayload: ExportTablePayload;
      let filenameBase = '';

      if (reportType === 'bus_wise') {
        const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : '';
        if (!vehicleId) {
          throw new AppError(400, 'VEHICLE_ID_REQUIRED', 'Please select a vehicle for Bus-wise export.');
        }
        const { fromDate, toDate } = parseDateRange(req.query);
        const report = await generateBusWiseReportData(db, vehicleId, fromDate, toDate);
        filenameBase = `anshul-bus-report-${report.vehicle.vehicleName.replace(/\s+/g, '-')}-${fromDate}-to-${toDate}`;

        exportPayload = {
          lang,
          reportTitle: lang === 'hi' ? 'बस-वार ईंधन रिपोर्ट' : 'Bus-wise Fuel Report',
          vehicleLabel:
            lang === 'hi'
              ? `वाहन: ${report.vehicle.vehicleName}${report.vehicle.vehicleNumber ? ` (${report.vehicle.vehicleNumber})` : ''}`
              : `Vehicle: ${report.vehicle.vehicleName}${report.vehicle.vehicleNumber ? ` (${report.vehicle.vehicleNumber})` : ''}`,
          periodLabel:
            lang === 'hi'
              ? `अवधि: ${report.period.fromDateDisplay} से ${report.period.toDateDisplay}`
              : `Reporting Period: ${report.period.fromDateDisplay} to ${report.period.toDateDisplay}`,
          generatedDateLabel,
          headers:
            lang === 'hi'
              ? ['क्र.', 'दिनांक', 'कार्य दिवसों का अंतराल', 'पिछली रीडिंग', 'वर्तमान रीडिंग', 'किमी', 'ईंधन (L)', 'औसत (km/L)', 'राशि (₹)']
              : ['S.No.', 'Date', 'Working Day Gap', 'Previous Reading', 'Current Reading', 'KM', 'Fuel (L)', 'Average (km/L)', 'Amount (₹)'],
          rows: report.rows.map((r) => [
            r.sNo,
            r.dateDisplay,
            r.gapDays,
            r.previousReadingKm,
            r.currentReadingKm,
            r.kilometres,
            r.fuelLitres,
            r.averageKmPerLitre,
            r.amountInr,
          ]),
          summaryLines:
            lang === 'hi'
              ? [
                  {
                    label: 'औसत कार्य दिवस अंतराल (दिन)',
                    value: report.summary.averageGapDays !== null ? `${report.summary.averageGapDays} दिन` : 'N/A',
                  },
                  { label: 'कुल तय किलोमीटर', value: `${report.summary.totalKilometres} km` },
                  {
                    label: 'कुल औसत माइलेज (km/L)',
                    value:
                      report.summary.overallMileageKmPerLitre !== null
                        ? `${report.summary.overallMileageKmPerLitre.toFixed(2)} km/L`
                        : 'N/A',
                  },
                  { label: 'कुल ईंधन (लीटर)', value: `${report.summary.totalFuelLitres.toFixed(2)} L` },
                  { label: 'कुल ईंधन राशि (₹)', value: `₹${report.summary.totalFuelAmountInr.toFixed(2)}` },
                ]
              : [
                  {
                    label: 'Average Working Day Gap (Days)',
                    value: report.summary.averageGapDays !== null ? `${report.summary.averageGapDays} days` : 'N/A',
                  },
                  { label: 'Total Kilometres Travelled', value: `${report.summary.totalKilometres} km` },
                  {
                    label: 'Overall Mileage (km/L)',
                    value:
                      report.summary.overallMileageKmPerLitre !== null
                        ? `${report.summary.overallMileageKmPerLitre.toFixed(2)} km/L`
                        : 'N/A',
                  },
                  { label: 'Total Fuel Filled (Litres)', value: `${report.summary.totalFuelLitres.toFixed(2)} L` },
                  { label: 'Total Fuel Amount (₹)', value: `₹${report.summary.totalFuelAmountInr.toFixed(2)}` },
                ],
        };
      } else {
        const defaultMonth = Number(nowIst.isoDate.slice(5, 7));
        const defaultYear = Number(nowIst.isoDate.slice(0, 4));
        const month = Number(req.query.month ?? defaultMonth);
        const year = Number(req.query.year ?? defaultYear);
        const report = await generateMonthlyReportData(db, month, year);
        const monthPadded = String(month).padStart(2, '0');
        filenameBase = `anshul-monthly-report-${year}-${monthPadded}`;

        exportPayload = {
          lang,
          reportTitle: lang === 'hi' ? 'मासिक ईंधन व्यय रिपोर्ट' : 'Monthly Fuel Expenditure Report',
          periodLabel:
            lang === 'hi'
              ? `अवधि: ${monthPadded}-${year}`
              : `Reporting Period: ${monthPadded}-${year}`,
          generatedDateLabel,
          headers:
            lang === 'hi'
              ? ['क्र.', 'वाहन का नाम', 'कुल ईंधन (लीटर)', 'कुल राशि (₹)']
              : ['S.No.', 'Vehicle Name', 'Total Fuel (Litres)', 'Total Amount (₹)'],
          rows: report.rows.map((r) => [r.sNo, r.vehicleName, r.totalLitres, r.totalAmountInr]),
          summaryLines:
            lang === 'hi'
              ? [
                  { label: 'कुल ईंधन (लीटर)', value: `${report.grandTotalLitres.toFixed(2)} L` },
                  { label: 'कुल ईंधन व्यय (₹)', value: `₹${report.grandTotalAmountInr.toFixed(2)}` },
                ]
              : [
                  { label: 'Grand Total Fuel Filled (Litres)', value: `${report.grandTotalLitres.toFixed(2)} L` },
                  { label: 'Grand Total Fuel Expenditure (₹)', value: `₹${report.grandTotalAmountInr.toFixed(2)}` },
                ],
        };
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'REPORT_EXPORTED',
        entityType: 'report',
        entityId: reportType,
        newValues: { format, lang, filenameBase },
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      if (format === 'pdf') {
        const buffer = await buildExportPdfBuffer(exportPayload);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
        res.send(buffer);
        return;
      }

      if (format === 'xlsx') {
        const buffer = await buildExportXlsxBuffer(exportPayload);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
        res.send(buffer);
        return;
      }

      const csvBuffer = buildExportCsvBuffer(exportPayload);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
      res.send(csvBuffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
