import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { parseFuelImportWorkbook } from '../src/modules/fuel-records/excelImport.service.js';

describe('Excel Import Parser', () => {
  it('parses standard Fuel Import rows and skips 1970-01-01 or blank rows with diagnostics', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Fuel Import');
    ws.addRow([
      'Vehicle Name',
      'Fuel Date (YYYY-MM-DD)',
      'Time (HH:MM)',
      'Odometer Reading (km)',
      'Fuel Quantity (L)',
      'Fuel Amount (INR)',
      'Diesel Rate (INR/L)',
      'Remarks',
    ]);
    ws.addRow(['Bus 01', '2026-11-10', '10:30', 25000, 50.5, null, 93.4, 'Rate auto compute']);
    ws.addRow(['Bus 02', new Date('1970-01-01T00:00:00Z'), '11:00', 60000, 40, 4000, null, 'Bad sentinel date']);
    ws.addRow([null, null, null, null, null, null, null, null]);

    const buf = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    const parsed = await parseFuelImportWorkbook(buf);

    expect(parsed.sheetName).toBe('Fuel Import');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]!.vehicleLookup).toBe('Bus 01');
    expect(parsed.rows[0]!.fuelDateIso).toBe('2026-11-10');
    expect(parsed.rows[0]!.fuelAmountInr).toBeCloseTo(4716.7, 2);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]!.rowNumber).toBe(3);
  });
});
