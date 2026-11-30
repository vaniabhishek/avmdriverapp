import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  computeBusReportSummary,
  computeFuelMetrics,
  computeWorkingDayGapBreakdown,
  type WorkingDayCalendarConfig,
} from '../src/modules/fuel-records/fuelCalculation.service.js';
import { formatNotificationMessage } from '../src/modules/notifications/notifications.service.js';
import {
  buildExportCsvBuffer,
  buildExportPdfBuffer,
  buildExportXlsxBuffer,
} from '../src/modules/reports/reportExport.service.js';

describe('FuelCalculationService (Working-Day Gap & Full-Tank Mileage)', () => {
  it('returns null gap, km, and mileage for first entry', () => {
    const metrics = computeFuelMetrics({
      currentOdometerKm: 25000,
      currentDateIso: '2026-11-10',
      currentLitres: 50,
      previousOdometerKm: null,
      previousDateIso: null,
    });
    expect(metrics.gapDays).toBeNull();
    expect(metrics.gapBreakdown).toBeNull();
    expect(metrics.distanceTravelledKm).toBeNull();
    expect(metrics.mileageKmPerLitre).toBeNull();
  });

  it('computes Section 6 breakdown example (20 Nov -> 26 Nov, 1 Sunday + 1 Holiday = 4 working days)', () => {
    const calendar: WorkingDayCalendarConfig = {
      weeklyOffWeekdays: [0],
      entries: [
        {
          holidayDate: '2026-11-23',
          dayType: 'HOLIDAY',
          title: 'Guru Nanak Jayanti',
          category: 'FESTIVAL',
          vehicleId: null,
        },
      ],
    };
    const breakdown = computeWorkingDayGapBreakdown('2026-11-20', '2026-11-26', 'v1', calendar);
    expect(breakdown).not.toBeNull();
    expect(breakdown!.totalCalendarDays).toBe(6);
    expect(breakdown!.sundaysCount).toBe(1);
    expect(breakdown!.otherHolidaysCount).toBe(1);
    expect(breakdown!.uniqueNonWorkingDays).toBe(2);
    expect(breakdown!.workingDayGap).toBe(4);
  });

  it('excludes current date if it falls on a Sunday unless overridden as working day', () => {
    // 2026-11-10 (Tue) -> 2026-11-15 (Sun): Sat 14 is working, Sun 15 is excluded => 4 working days
    const metricsDefault = computeFuelMetrics({
      currentOdometerKm: 25360,
      currentDateIso: '2026-11-15',
      currentLitres: 60,
      previousOdometerKm: 25000,
      previousDateIso: '2026-11-10',
      vehicleId: 'v1',
    });
    expect(metricsDefault.gapDays).toBe(4);
    expect(metricsDefault.gapBreakdown!.sundaysCount).toBe(1);
    expect(metricsDefault.distanceTravelledKm).toBe(360);
    expect(metricsDefault.mileageKmPerLitre).toBe(6.0);

    // Override 2026-11-15 (Sun) as WORKING_DAY => 5 working days
    const metricsOverride = computeFuelMetrics({
      currentOdometerKm: 25360,
      currentDateIso: '2026-11-15',
      currentLitres: 60,
      previousOdometerKm: 25000,
      previousDateIso: '2026-11-10',
      vehicleId: 'v1',
      calendar: {
        weeklyOffWeekdays: [0],
        entries: [
          {
            holidayDate: '2026-11-15',
            dayType: 'WORKING_DAY',
            title: 'Extra School Day',
            category: 'WEEKLY_OVERRIDE',
            vehicleId: null,
          },
        ],
      },
    });
    expect(metricsOverride.gapDays).toBe(5);
    expect(metricsOverride.gapBreakdown!.sundaysCount).toBe(0);
  });

  it('deduplicates festivals on Sundays and duplicate holiday rows cleanly', () => {
    const calendar: WorkingDayCalendarConfig = {
      weeklyOffWeekdays: [0],
      entries: [
        { holidayDate: '2026-11-22', dayType: 'HOLIDAY', title: 'Sunday Festival', category: 'FESTIVAL' },
        { holidayDate: '2026-11-24', dayType: 'HOLIDAY', title: 'Holiday A', category: 'FESTIVAL' },
        { holidayDate: '2026-11-24', dayType: 'HOLIDAY', title: 'Holiday B', category: 'GOVERNMENT' },
      ],
    };
    const breakdown = computeWorkingDayGapBreakdown('2026-11-20', '2026-11-26', 'v1', calendar);
    // Calendar days: 6 (21..26). Excluded: 22 (Sun+Festival counted ONCE), 24 (counted ONCE) => 2 unique non-working => gap 4
    expect(breakdown!.totalCalendarDays).toBe(6);
    expect(breakdown!.sundaysCount).toBe(1);
    expect(breakdown!.overlapCount).toBe(1);
    expect(breakdown!.otherHolidaysCount).toBe(1);
    expect(breakdown!.uniqueNonWorkingDays).toBe(2);
    expect(breakdown!.workingDayGap).toBe(4);
  });

  it('supports vehicle-specific operational working-day exception on school holidays', () => {
    const calendar: WorkingDayCalendarConfig = {
      weeklyOffWeekdays: [0],
      entries: [
        { holidayDate: '2026-11-25', dayType: 'HOLIDAY', title: 'School Break', vehicleId: null },
        { holidayDate: '2026-11-25', dayType: 'WORKING_DAY', title: 'Bus 01 Special Trip', vehicleId: 'bus-01' },
      ],
    };
    const bus1 = computeWorkingDayGapBreakdown('2026-11-24', '2026-11-26', 'bus-01', calendar);
    const bus2 = computeWorkingDayGapBreakdown('2026-11-24', '2026-11-26', 'bus-02', calendar);
    expect(bus1!.workingDayGap).toBe(2); // 25 Nov counts as working day for Bus 01
    expect(bus2!.workingDayGap).toBe(1); // 25 Nov excluded for Bus 02
  });

  it('handles leap years, month/year boundaries, vacations, Saturdays, and same-day entries', () => {
    // Leap year: 2024-02-28 -> 2024-03-02 (Feb 29 Thu, Mar 1 Fri, Mar 2 Sat = 3 working days, 0 Sundays)
    const leap = computeWorkingDayGapBreakdown('2024-02-28', '2024-03-02', 'v1');
    expect(leap!.totalCalendarDays).toBe(3);
    expect(leap!.sundaysCount).toBe(0);
    expect(leap!.workingDayGap).toBe(3);

    // Cross-year winter vacation 2026-12-28 .. 2027-01-03 (with 31 Dec, 1 Jan, 2 Jan holidays)
    const vacationCalendar: WorkingDayCalendarConfig = {
      weeklyOffWeekdays: [0],
      entries: [
        { holidayDate: '2026-12-31', dayType: 'HOLIDAY', title: 'Winter Break' },
        { holidayDate: '2027-01-01', dayType: 'HOLIDAY', title: 'Winter Break' },
        { holidayDate: '2027-01-02', dayType: 'HOLIDAY', title: 'Winter Break' },
      ],
    };
    // 2026-12-28 (Mon) -> 2027-01-04 (Mon): 7 days (29 Tue, 30 Wed, 31 Hol, 1 Hol, 2 Hol, 3 Sun, 4 Mon)
    // Unique non-working = 4 (31, 1, 2, 3 Sun) => Working Gap = 3
    const crossYear = computeWorkingDayGapBreakdown('2026-12-28', '2027-01-04', 'v1', vacationCalendar);
    expect(crossYear!.totalCalendarDays).toBe(7);
    expect(crossYear!.uniqueNonWorkingDays).toBe(4);
    expect(crossYear!.workingDayGap).toBe(3);

    // Same-day entries => 0 working day gap
    const sameDay = computeFuelMetrics({
      currentOdometerKm: 25480,
      currentDateIso: '2026-11-15',
      currentLitres: 20,
      previousOdometerKm: 25360,
      previousDateIso: '2026-11-15',
    });
    expect(sameDay.gapDays).toBe(0);
    expect(sameDay.distanceTravelledKm).toBe(120);
    expect(sameDay.mileageKmPerLitre).toBe(6.0);
  });

  it('computes weighted overall mileage (not simple average) and preserves first-entry totals', () => {
    const summary = computeBusReportSummary([
      { gapDays: null, kilometres: null, fuelLitres: 50, amountInr: 4500, isMileageEligible: false },
      { gapDays: 4, kilometres: 300, fuelLitres: 50, amountInr: 4500, isMileageEligible: true },
      { gapDays: 2, kilometres: 100, fuelLitres: 10, amountInr: 900, isMileageEligible: true },
    ]);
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
      headers: [
        'क्र.',
        'दिनांक',
        'कार्य दिवसों का अंतराल',
        'पिछली रीडिंग',
        'वर्तमान रीडिंग',
        'किमी',
        'ईंधन (L)',
        'औसत (km/L)',
        'राशि (₹)',
      ],
      rows: [[1, '28-11-2026', 4, 25000, 25360, 360, 60, 6.0, 5400]],
      summaryLines: [{ label: 'कुल ईंधन राशि (₹)', value: '₹5400.00' }],
    };

    const pdf = await buildExportPdfBuffer(payload);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const xlsx = await buildExportXlsxBuffer(payload);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as unknown as Parameters<ExcelJS.Workbook['xlsx']['load']>[0]);
    const sheet = wb.worksheets[0]!;
    const dataRow = sheet.getRow(9);
    expect(typeof dataRow.getCell(6).value).toBe('number');
    expect(dataRow.getCell(6).value).toBe(360);

    const csv = buildExportCsvBuffer(payload);
    expect(csv.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    expect(csv.toString('utf8')).toContain('कार्य दिवसों का अंतराल');
  });

  it('formats English and Hindi notifications cleanly', () => {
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
      workingDayGapDays: 4,
      isFlagged: false,
      flagLabels: [],
    };
    const enMsg = formatNotificationMessage(firstEntryPayload, 'FUEL_ENTRY', 'en');
    expect(enMsg.title).toBe('New Fuel Entry – Bus 01');
    expect(enMsg.body).toContain('Working Gap: 4 Days');
    const hiMsg = formatNotificationMessage(firstEntryPayload, 'FUEL_ENTRY', 'hi');
    expect(hiMsg.body).toContain('कार्य दिवस अंतराल: 4 दिन');
  });
});
