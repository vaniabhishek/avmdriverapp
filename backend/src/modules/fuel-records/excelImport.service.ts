import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import type { DbClient } from '../../db/pool.js';
import { AppError } from '../../shared/types/api.js';
import { toIstParts } from '../../shared/utils/istDate.js';
import { evaluateFuelAnomalies } from '../anomalies/anomaly.engine.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { loadAppSettings } from '../settings/settings.routes.js';
import { computeFuelMetrics, recalculateVehicleChain } from './fuelCalculation.service.js';

export interface ParsedExcelFuelRow {
  rowNumber: number;
  vehicleLookup: string;
  fuelDateIso: string;
  fuelTimeSql: string;
  capturedAtIso: string;
  odometerKm: number;
  fuelQuantityLitres: number;
  fuelAmountInr: number;
  remarks: string | null;
}

export interface ExcelImportRowError {
  rowNumber: number;
  vehicleText: string;
  reason: string;
}

export interface ExcelImportSummary {
  sheetName: string;
  totalParsedRows: number;
  importedCount: number;
  skippedDuplicatesCount: number;
  flaggedCount: number;
  affectedVehicles: string[];
  errors: ExcelImportRowError[];
}

function unwrapCellValue(raw: ExcelJS.CellValue): unknown {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) return raw;
  if (typeof raw === 'object') {
    const obj = raw as unknown as Record<string, unknown>;
    if ('result' in obj && obj.result !== undefined) return obj.result;
    if ('hyperlink' in obj && typeof obj.hyperlink === 'string') return obj.hyperlink;
    if ('text' in obj && typeof obj.text === 'string') return obj.text;
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((r) => r.text ?? '').join('');
    }
  }
  return raw;
}

function parseDateIso(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const iso = raw.toISOString().slice(0, 10);
    // Reject Excel epoch 0 / 1970-01-01 sentinel dates from corrupted exports
    if (iso <= '1975-01-01') return null;
    return iso;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  // YYYY-MM-DD
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (ymd) {
    const iso = `${ymd[1]}-${ymd[2]!.padStart(2, '0')}-${ymd[3]!.padStart(2, '0')}`;
    return iso <= '1975-01-01' ? null : iso;
  }
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`;
    return iso <= '1975-01-01' ? null : iso;
  }
  return null;
}

function parseTimeSql(rawTime: unknown, timestampCell: unknown): string {
  if (rawTime instanceof Date && !Number.isNaN(rawTime.getTime())) {
    return toIstParts(rawTime).sqlTime;
  }
  const rawStr = String(rawTime ?? '').trim();
  const hhmm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(rawStr);
  if (hhmm) {
    return `${hhmm[1]!.padStart(2, '0')}:${hhmm[2]!}:${(hhmm[3] ?? '00').padStart(2, '0')}`;
  }
  if (timestampCell instanceof Date && !Number.isNaN(timestampCell.getTime())) {
    return toIstParts(timestampCell).sqlTime;
  }
  return '12:00:00';
}

function normalizeVehicleMatch(
  rawVehicle: string,
  vehicles: Array<{
    id: string;
    vehicle_code: string;
    vehicle_name: string;
    vehicle_number: string | null;
    assigned_driver_id: string | null;
    tank_capacity_litres: string | null;
  }>
) {
  const cleaned = rawVehicle.trim().replace(/\s+/g, ' ');
  const lower = cleaned.toLowerCase();

  for (const v of vehicles) {
    if (
      v.vehicle_name.toLowerCase() === lower ||
      v.vehicle_code.toLowerCase() === lower ||
      (v.vehicle_number && v.vehicle_number.toLowerCase() === lower)
    ) {
      return v;
    }
  }

  // Legacy Google Form names like "02 राकेशभाई", "06 अंकितभाई", or "Bus 03 राजेशभाई"
  const busNumMatch = /^(?:bus\s*)?0?([1-9])\b/i.exec(cleaned);
  if (busNumMatch) {
    const targetName = `bus ${busNumMatch[1]!.padStart(2, '0')}`;
    const found = vehicles.find((v) => v.vehicle_name.toLowerCase() === targetName);
    if (found) return found;
  }

  // Legacy Toofan mapping if present
  if (cleaned.includes('तूफ़ान') || lower.includes('toofan')) {
    return vehicles.find((v) => v.vehicle_name.toLowerCase() === 'force 01') ?? null;
  }

  return null;
}

export async function parseFuelImportWorkbook(buffer: Buffer): Promise<{
  sheetName: string;
  rows: ParsedExcelFuelRow[];
  errors: ExcelImportRowError[];
}> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook['xlsx']['load']>[0]);

  const ws =
    wb.getWorksheet('Fuel Import') ??
    wb.getWorksheet('Fuel_Import') ??
    wb.getWorksheet('Form Responses 1') ??
    wb.worksheets[0];

  if (!ws || ws.rowCount < 2) {
    throw new AppError(400, 'EMPTY_EXCEL', 'Excel file contains no data rows.');
  }

  const headerRow = ws.getRow(1);
  const colIndex = {
    timestamp: -1,
    vehicle: -1,
    date: -1,
    time: -1,
    odometer: -1,
    rate: -1,
    litres: -1,
    amount: -1,
    receipt: -1,
    fullTank: -1,
    remarks: -1,
  };

  for (let c = 1; c <= ws.columnCount; c++) {
    const h = String(unwrapCellValue(headerRow.getCell(c).value) ?? '')
      .trim()
      .toLowerCase();
    if (!h) continue;
    if (h.includes('timestamp')) colIndex.timestamp = c;
    else if (h.includes('vehicle') || h.includes('bus number') || h.includes('बस नंबर')) {
      colIndex.vehicle = c;
    } else if (h.includes('date') || h.includes('तारीख')) {
      colIndex.date = c;
    } else if (h === 'time' || h.includes('time (')) {
      colIndex.time = c;
    } else if (h.includes('odometer') || h.includes('ओडोमीटर') || h.includes('reading')) {
      colIndex.odometer = c;
    } else if (h.includes('rate')) {
      colIndex.rate = c;
    } else if (h.includes('litres') || h.includes('liter') || h.includes('quantity') || h.includes('डीजल') || h.includes('fuel filled')) {
      colIndex.litres = c;
    } else if (h.includes('amount') || h.includes('inr') || h.includes('राशि')) {
      colIndex.amount = c;
    } else if (h.includes('receipt') || h.includes('रसीद')) {
      colIndex.receipt = c;
    } else if (h.includes('टैंक') || h.includes('full tank')) {
      colIndex.fullTank = c;
    } else if (h.includes('remark') || h.includes('note')) {
      colIndex.remarks = c;
    }
  }

  if (colIndex.vehicle < 1 || colIndex.date < 1 || colIndex.odometer < 1 || colIndex.litres < 1) {
    throw new AppError(
      400,
      'INVALID_EXCEL_COLUMNS',
      'Excel header must include Vehicle Name, Fuel Date, Odometer Reading (km), and Fuel Quantity (L).'
    );
  }

  if (colIndex.amount < 1 && colIndex.rate < 1) {
    throw new AppError(
      400,
      'MISSING_AMOUNT_OR_RATE_COLUMN',
      'Excel header must include either Fuel Amount (INR) or Diesel Rate (INR/L).'
    );
  }

  const todayIso = toIstParts(new Date()).isoDate;
  const rows: ParsedExcelFuelRow[] = [];
  const errors: ExcelImportRowError[] = [];

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vehicleRaw = String(unwrapCellValue(row.getCell(colIndex.vehicle).value) ?? '').trim();
    const dateRaw = unwrapCellValue(row.getCell(colIndex.date).value);
    const odoRaw = unwrapCellValue(row.getCell(colIndex.odometer).value);
    const litresRaw = unwrapCellValue(row.getCell(colIndex.litres).value);

    // Skip completely empty trailing rows from Google Forms
    if (!vehicleRaw && (dateRaw === null || dateRaw === '') && odoRaw === null && litresRaw === null) {
      continue;
    }

    const fuelDateIso = parseDateIso(dateRaw);
    if (!fuelDateIso) {
      errors.push({
        rowNumber: r,
        vehicleText: vehicleRaw || '(blank)',
        reason: `Invalid or missing fuel date (${String(dateRaw ?? '')}). Dates must be after 1975 and formatted as YYYY-MM-DD or DD-MM-YYYY.`,
      });
      continue;
    }
    if (fuelDateIso > todayIso) {
      errors.push({
        rowNumber: r,
        vehicleText: vehicleRaw,
        reason: `Future date (${fuelDateIso}) is not permitted.`,
      });
      continue;
    }

    const odoNum = Number(odoRaw);
    const litresNum = Number(litresRaw);
    if (!vehicleRaw || Number.isNaN(odoNum) || odoNum < 0 || Number.isNaN(litresNum) || litresNum <= 0) {
      errors.push({
        rowNumber: r,
        vehicleText: vehicleRaw || '(blank)',
        reason: 'Vehicle Name, valid non-negative Odometer, and positive Fuel Litres are required.',
      });
      continue;
    }

    const amountRaw = colIndex.amount > 0 ? Number(unwrapCellValue(row.getCell(colIndex.amount).value)) : NaN;
    const rateRaw = colIndex.rate > 0 ? Number(unwrapCellValue(row.getCell(colIndex.rate).value)) : NaN;
    let amountInr = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : NaN;
    if (Number.isNaN(amountInr) && Number.isFinite(rateRaw) && rateRaw > 0) {
      amountInr = litresNum * rateRaw;
    }
    if (!Number.isFinite(amountInr) || amountInr <= 0) {
      errors.push({
        rowNumber: r,
        vehicleText: vehicleRaw,
        reason: 'Missing valid Fuel Amount (INR) or Diesel Rate.',
      });
      continue;
    }

    const tsRaw = colIndex.timestamp > 0 ? unwrapCellValue(row.getCell(colIndex.timestamp).value) : null;
    const timeRaw = colIndex.time > 0 ? unwrapCellValue(row.getCell(colIndex.time).value) : null;
    const fuelTimeSql = parseTimeSql(timeRaw, tsRaw);
    const capturedAtIso = new Date(`${fuelDateIso}T${fuelTimeSql}+05:30`).toISOString();

    const remarkParts: string[] = [];
    if (colIndex.remarks > 0) {
      const rem = String(unwrapCellValue(row.getCell(colIndex.remarks).value) ?? '').trim();
      if (rem) remarkParts.push(rem);
    }
    if (colIndex.fullTank > 0) {
      const ft = String(unwrapCellValue(row.getCell(colIndex.fullTank).value) ?? '').trim();
      if (ft && ft.toUpperCase() !== 'YESS' && ft.toUpperCase() !== 'YES') {
        remarkParts.push(`Legacy form tank flag: ${ft}`);
      }
    }
    if (colIndex.receipt > 0) {
      const rec = String(unwrapCellValue(row.getCell(colIndex.receipt).value) ?? '').trim();
      if (rec) remarkParts.push(`Receipt link: ${rec}`);
    }
    if (remarkParts.length === 0) {
      remarkParts.push('Imported via Excel');
    }

    rows.push({
      rowNumber: r,
      vehicleLookup: vehicleRaw,
      fuelDateIso,
      fuelTimeSql,
      capturedAtIso,
      odometerKm: Number(odoNum.toFixed(2)),
      fuelQuantityLitres: Number(litresNum.toFixed(2)),
      fuelAmountInr: Number(amountInr.toFixed(2)),
      remarks: remarkParts.join(' | ').slice(0, 500),
    });
  }

  return { sheetName: ws.name, rows, errors };
}

export async function importFuelRecordsFromExcel(
  db: DbClient,
  buffer: Buffer,
  actor: { adminId: string | null; adminLabel: string; ipAddress?: string | null; userAgent?: string | null }
): Promise<ExcelImportSummary> {
  const { sheetName, rows, errors } = await parseFuelImportWorkbook(buffer);
  const settings = await loadAppSettings(db);

  const vehiclesRes = await db.query<{
    id: string;
    vehicle_code: string;
    vehicle_name: string;
    vehicle_number: string | null;
    assigned_driver_id: string | null;
    tank_capacity_litres: string | null;
  }>(
    'SELECT id, vehicle_code, vehicle_name, vehicle_number, assigned_driver_id, tank_capacity_litres::text FROM vehicles'
  );
  const vehicles = vehiclesRes.rows;

  // Sort chronologically so consecutive anomaly checks run in real time order
  const sortedRows = [...rows].sort((a, b) => a.capturedAtIso.localeCompare(b.capturedAtIso));

  let importedCount = 0;
  let skippedDuplicatesCount = 0;
  let flaggedCount = 0;
  const affectedVehicleIds = new Set<string>();
  const affectedVehicleNames = new Set<string>();

  for (const row of sortedRows) {
    const vehicle = normalizeVehicleMatch(row.vehicleLookup, vehicles);
    if (!vehicle || !vehicle.assigned_driver_id) {
      errors.push({
        rowNumber: row.rowNumber,
        vehicleText: row.vehicleLookup,
        reason: 'Could not match Vehicle Name to any registered vehicle with an assigned driver.',
      });
      continue;
    }

    // Duplicate protection: same vehicle, date, odometer, and fuel quantity
    const existingDup = await db.query<{ id: string }>(
      `SELECT id FROM fuel_records
       WHERE vehicle_id = $1
         AND fuel_date_ist = $2::date
         AND odometer_km = $3
         AND fuel_quantity_litres = $4
         AND record_status <> 'CANCELLED'
       LIMIT 1`,
      [vehicle.id, row.fuelDateIso, row.odometerKm, row.fuelQuantityLitres]
    );
    if (existingDup.rows[0]) {
      skippedDuplicatesCount += 1;
      continue;
    }

    const prevRes = await db.query<{ odometer_km: string | number; fuel_date_ist: string }>(
      `SELECT odometer_km::text, fuel_date_ist::text
       FROM fuel_records
       WHERE vehicle_id = $1
         AND record_status <> 'CANCELLED'
         AND (fuel_date_ist, fuel_time_ist, captured_at, created_at) <= ($2::date, $3::time, $4::timestamptz, NOW())
       ORDER BY fuel_date_ist DESC, fuel_time_ist DESC, captured_at DESC, created_at DESC
       LIMIT 1`,
      [vehicle.id, row.fuelDateIso, row.fuelTimeSql, row.capturedAtIso]
    );
    const previousOdometerKm =
      prevRes.rows[0]?.odometer_km !== undefined && prevRes.rows[0]?.odometer_km !== null
        ? Number(prevRes.rows[0].odometer_km)
        : null;
    const previousDateIso = prevRes.rows[0]?.fuel_date_ist ?? null;

    const metrics = computeFuelMetrics({
      currentOdometerKm: row.odometerKm,
      currentDateIso: row.fuelDateIso,
      currentLitres: row.fuelQuantityLitres,
      previousOdometerKm,
      previousDateIso,
    });

    const dayCountRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM fuel_records
       WHERE vehicle_id = $1 AND fuel_date_ist = $2::date AND record_status <> 'CANCELLED'`,
      [vehicle.id, row.fuelDateIso]
    );
    const entriesTodayForVehicle = Number(dayCountRes.rows[0]?.count ?? '0');

    const anomalies = evaluateFuelAnomalies({
      odometerKm: row.odometerKm,
      previousOdometerKm,
      fuelQuantityLitres: row.fuelQuantityLitres,
      fuelAmountInr: row.fuelAmountInr,
      vehicleTankCapacityLitres: vehicle.tank_capacity_litres ? Number(vehicle.tank_capacity_litres) : null,
      hasReceipt: true,
      hasRecentDuplicate: false,
      entriesTodayForVehicle,
      thresholds: settings.anomalyThresholds,
    });

    const isFlagged = anomalies.length > 0;
    if (isFlagged) flaggedCount += 1;

    const compactDate = row.fuelDateIso.replace(/-/g, '');
    const seqRes = await db.query<{ seq: string }>("SELECT nextval('fuel_transaction_seq')::text AS seq");
    const transactionCode = `AVM-${compactDate}-${(seqRes.rows[0]?.seq ?? '1').padStart(4, '0')}`;

    const ins = await db.query<{ id: string }>(
      `INSERT INTO fuel_records (
         transaction_code, client_transaction_id, vehicle_id, driver_id,
         fuel_date_ist, fuel_time_ist, captured_at, odometer_km, previous_odometer_km,
         distance_travelled_km, fuel_filling_gap_days, mileage_km_per_litre,
         fuel_quantity_litres, fuel_amount_inr, remarks,
         submission_source, record_status, is_flagged
       ) VALUES (
         $1, $2, $3, $4,
         $5::date, $6::time, $7::timestamptz, $8, $9,
         $10, $11, $12,
         $13, $14, $15,
         'ONLINE', $16, $17
       ) RETURNING id`,
      [
        transactionCode,
        crypto.randomUUID(),
        vehicle.id,
        vehicle.assigned_driver_id,
        row.fuelDateIso,
        row.fuelTimeSql,
        row.capturedAtIso,
        row.odometerKm,
        metrics.previousOdometerKm,
        metrics.distanceTravelledKm,
        metrics.gapDays,
        metrics.mileageKmPerLitre,
        row.fuelQuantityLitres,
        row.fuelAmountInr,
        row.remarks,
        isFlagged ? 'UNDER_REVIEW' : 'VERIFIED',
        isFlagged,
      ]
    );

    const recordId = ins.rows[0]!.id;
    for (const flag of anomalies) {
      await db.query(
        `INSERT INTO anomaly_flags (fuel_record_id, rule_code, display_label, description)
         VALUES ($1, $2, $3, $4)`,
        [recordId, flag.ruleCode, flag.displayLabel, flag.description]
      );
    }

    importedCount += 1;
    affectedVehicleIds.add(vehicle.id);
    affectedVehicleNames.add(vehicle.vehicle_name);
  }

  for (const vid of affectedVehicleIds) {
    await recalculateVehicleChain(db, vid);
  }

  await writeAuditLog(db, {
    actorType: actor.adminId ? 'ADMIN' : 'SYSTEM',
    actorId: actor.adminId,
    actorLabel: actor.adminLabel,
    action: 'FUEL_RECORDS_EXCEL_IMPORTED',
    entityType: 'fuel_record',
    entityId: sheetName,
    newValues: {
      sheetName,
      importedCount,
      skippedDuplicatesCount,
      flaggedCount,
      affectedVehicles: [...affectedVehicleNames],
      errorCount: errors.length,
    },
    ipAddress: actor.ipAddress ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return {
    sheetName,
    totalParsedRows: rows.length,
    importedCount,
    skippedDuplicatesCount,
    flaggedCount,
    affectedVehicles: [...affectedVehicleNames],
    errors,
  };
}

export async function buildFuelImportTemplateBuffer(db: DbClient): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Fuel Import');
  const guide = wb.addWorksheet('Instructions & Vehicles');

  ws.columns = [
    { header: 'Vehicle Name', key: 'vehicleName', width: 16 },
    { header: 'Fuel Date (YYYY-MM-DD)', key: 'fuelDate', width: 22 },
    { header: 'Time (HH:MM)', key: 'fuelTime', width: 14 },
    { header: 'Odometer Reading (km)', key: 'odometerKm', width: 22 },
    { header: 'Fuel Quantity (L)', key: 'fuelQuantityLitres', width: 18 },
    { header: 'Fuel Amount (INR)', key: 'fuelAmountInr', width: 18 },
    { header: 'Diesel Rate (INR/L)', key: 'dieselRate', width: 18 },
    { header: 'Remarks', key: 'remarks', width: 28 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF31358E' } };
  });

  ws.addRow({
    vehicleName: 'Bus 01',
    fuelDate: '2026-11-15',
    fuelTime: '14:30',
    odometerKm: 25360,
    fuelQuantityLitres: 60.0,
    fuelAmountInr: 5604.0,
    dieselRate: 93.4,
    remarks: 'Sample full tank refill',
  });

  const vehiclesRes = await db.query<{
    vehicle_name: string;
    vehicle_category: string;
    full_name: string | null;
  }>(
    `SELECT v.vehicle_name, v.vehicle_category, d.full_name
     FROM vehicles v
     LEFT JOIN drivers d ON d.id = v.assigned_driver_id
     ORDER BY v.display_order ASC, v.vehicle_name ASC`
  );

  guide.addRow(['Anshul – Drive App | Excel Fuel Import Instructions']).font = { bold: true, size: 13 };
  guide.addRow(['1. Fill rows in the "Fuel Import" sheet (do not rename columns in row 1).']);
  guide.addRow(['2. Date formats supported: YYYY-MM-DD (recommended) or DD-MM-YYYY. Future dates and 1970-01-01 dates are rejected.']);
  guide.addRow(['3. Provide Fuel Amount (INR). If left blank, provide Diesel Rate (INR/L) and Amount is auto-calculated (Quantity × Rate).']);
  guide.addRow(['4. Do not duplicate existing entries — matching Vehicle + Date + Odometer + Quantity rows are skipped safely.']);
  guide.addRow([]);
  guide.addRow(['Registered Vehicle Name', 'Category', 'Fixed Assigned Driver']).font = { bold: true };
  for (const v of vehiclesRes.rows) {
    guide.addRow([v.vehicle_name, v.vehicle_category, v.full_name ?? '']);
  }
  guide.getColumn(1).width = 30;
  guide.getColumn(2).width = 20;
  guide.getColumn(3).width = 25;

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
