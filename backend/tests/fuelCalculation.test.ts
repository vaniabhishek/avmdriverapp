import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  computeBusReportSummary,
  computeFuelMetrics,
} from '../src/modules/fuel-records/fuelCalculation.service.js';
import { formatNotificationMessage } from '../src/modules/notifications/notifications.service.js';
import {
  buildExportCsvBuffer,
  buildExportPdfBuffer,
  buildExportXlsxBuffer,
} from '../src/modules/reports/reportExport.service.js';

describe('FuelCalculationService (full-tank-to-full-tank)', () => {
  it('returns null gap, km, and mileage for first entry', () => {
    const metrics = computeFuelMetrics({
      currentOdometerKm: 25000,
      currentDateIso: '2026-11-10',
      currentLitres: 50,
      previousOdometerKm: null,
      previousDateIso: null,
    });
    expect(metrics.gapDays).toBeNull();
    expect(metrics.distanceTravelledKm).toBeNull();
    expect(metrics.mileageKmPerLitre).toBeNull();
  });

  it('calculates gap days, km, and mileage using current fuel quantity', () => {
    const metrics = computeFuelMetrics({
      currentOdometerKm: 25360,
      currentDateIso: '2026-11-15',
      currentLitres: 60,
      previousOdometerKm: 25000,
      previousDateIso: '2026-11-10',
    });
    expect(metrics.gapDays).toBe(5);
    expect(metrics.distanceTravelledKm).toBe(360);
    expect(metrics.mileageKmPerLitre).toBe(6.0);
  });

  it('sets gapDays to 0 for multiple entries on the same date', () => {
    const metrics = computeFuelMetrics({
      currentOdometerKm: 25480,
      currentDateIso: '2026-11-15',
      currentLitres: 20,
      previousOdometerKm: 25360,
      previousDateIso: '2026-11-15',
    });
    expect(metrics.gapDays).toBe(0);
    expect(metrics.distanceTravelledKm).toBe(120);
    expect(metrics.mileageKmPerLitre).toBe(6.0);
  });

  it('computes weighted overall mileage (not simple average) and preserves first-entry totals', () => {
    const summary = computeBusReportSummary([
      // First entry: excluded from mileage, included in totals
      { gapDays: null, kilometres: null, fuelLitres: 50, amountInr: 4500, isMileageEligible: false },
      // 300 km / 50 L = 6.00 km/L
      { gapDays: 4, kilometres: 300, fuelLitres: 50, amountInr: 4500, isMileageEligible: true },
      // 100 km / 10 L = 10.00 km/L
      { gapDays: 2, kilometres: 100, fuelLitres: 10, amountInr: 900, isMileageEligible: true },
    ]);
    // Weighted: (300 + 100) / (50 + 10) = 400 / 60 = 6.67 (NOT (6 + 10)/2 = 8.00)
    expect(summary.averageGapDays).toBe(3.0);
    expect(summary.totalKilometres).toBe(400);
    expect(summary.overallMileageKmPerLitre).toBe(6.67);
    expect(summary.totalFuelLitres).toBe(110);
    expect(summary.totalFuelAmountInr).toBe(9900);
  });
});

describe('Report Exports (PDF, XLSX, CSV) & Notifications', () => {
  it('generates valid PDF, numeric XLSX cells, and UTF-8 BOM Hindi CSV', async () => {
    const payload = {
      lang: 'hi' as const,
      reportTitle: 'बस-वार ईंधन रिपोर्ट',
      vehicleLabel: 'वाहन: Bus 01',
      periodLabel: 'अवधि: 01-11-2026 से 28-11-2026',
      generatedDateLabel: 'रिपोर्ट जनरेशन दिनांक: 28-11-2026 07:30 PM',
      headers: ['क्र.', 'दिनांक', 'अंतर (दिन)', 'पिछली रीडिंग', 'वर्तमान रीडिंग', 'किमी', 'ईंधन (L)', 'औसत (km/L)', 'राशि (₹)'],
      rows: [[1, '28-11-2026', 5, 25000, 25360, 360, 60, 6.0, 5400]],
      summaryLines: [{ label: 'कुल ईंधन राशि (₹)', value: '₹5400.00' }],
    };

    const pdf = await buildExportPdfBuffer(payload);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const xlsx = await buildExportXlsxBuffer(payload);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx);
    const sheet = wb.worksheets[0]!;
    // Row 9 is the first data row (after 6 metadata lines + blank + header)
    const dataRow = sheet.getRow(9);
    expect(typeof dataRow.getCell(6).value).toBe('number');
    expect(dataRow.getCell(6).value).toBe(360);

    const csv = buildExportCsvBuffer(payload);
    expect(csv.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    expect(csv.toString('utf8')).toContain('बस-वार ईंधन रिपोर्ट');
  });

  it('formats English and Hindi notifications with N/A for first entry', () => {
    const firstEntryPayload = {
      fuelRecordId: '1',
      transactionCode: 'AVM-1',
      vehicleId: 'v1',
      vehicleName: 'Bus 01',
      fuelDateDisplay: '28-11-2026',
      fuelTimeDisplay: '07:30 PM',
      fuelQuantityLitres: 60,
      fuelAmountInr: 5400,
      odometerKm: 25000,
      distanceTravelledKm: null,
      mileageKmPerLitre: null,
      isFlagged: false,
      flagLabels: [],
    };
    const enMsg = formatNotificationMessage(firstEntryPayload, 'FUEL_ENTRY', 'en');
    expect(enMsg.title).toBe('New Fuel Entry – Bus 01');
    expect(enMsg.body).toContain('Distance: N/A');
    expect(enMsg.body).toContain('Mileage: N/A');

    const hiMsg = formatNotificationMessage({ ...firstEntryPayload, isFlagged: true }, 'ANOMALY_ALERT', 'hi');
    expect(hiMsg.title).toBe('असामान्य ईंधन एंट्री – Bus 01');
    expect(hiMsg.body).toContain('Bus 01');
  });
});
