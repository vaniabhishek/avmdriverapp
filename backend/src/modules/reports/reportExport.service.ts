import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '../../../assets');
const fontsDir = path.join(assetsDir, 'fonts');
const logoPath = path.join(assetsDir, 'school_logo.jpg');

export interface ExportTablePayload {
  reportTitle: string;
  vehicleLabel?: string;
  periodLabel: string;
  generatedDateLabel: string;
  lang: 'en' | 'hi';
  headers: string[];
  rows: Array<Array<string | number | null>>;
  summaryLines: Array<{ label: string; value: string }>;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildExportCsvBuffer(payload: ExportTablePayload): Buffer {
  const metaLines = [
    ['Anshul Vidhya Mandir Higher Secondary School'],
    ['Anshul – Drive App'],
    [payload.reportTitle],
    ...(payload.vehicleLabel ? [[payload.vehicleLabel]] : []),
    [payload.periodLabel],
    [payload.generatedDateLabel],
    [],
    payload.headers,
    ...payload.rows.map((r) => r.map((c) => (c === null ? 'N/A' : c))),
    [],
    ...payload.summaryLines.map((s) => [s.label, s.value]),
  ];
  const csv = metaLines.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  // UTF-8 BOM ensures Hindi Devanagari and ₹ render properly in Excel
  return Buffer.from(`\uFEFF${csv}`, 'utf8');
}

export async function buildExportXlsxBuffer(payload: ExportTablePayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Anshul – Drive App';
  const sheet = workbook.addWorksheet(payload.lang === 'hi' ? 'रिपोर्ट' : 'Fuel Report');

  sheet.addRow(['Anshul Vidhya Mandir Higher Secondary School']).font = { bold: true, size: 13 };
  sheet.addRow(['Anshul – Drive App']).font = { bold: true, size: 11 };
  sheet.addRow([payload.reportTitle]).font = { bold: true };
  if (payload.vehicleLabel) sheet.addRow([payload.vehicleLabel]);
  sheet.addRow([payload.periodLabel]);
  sheet.addRow([payload.generatedDateLabel]);
  sheet.addRow([]);

  const headerRow = sheet.addRow(payload.headers);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF31358E' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  });

  // Keep true numeric types in Excel cells (never store numbers as text)
  for (const row of payload.rows) {
    const excelRow = sheet.addRow(row.map((cell) => (cell === null ? 'N/A' : cell)));
    excelRow.eachCell((cell) => {
      if (typeof cell.value === 'number') {
        cell.numFmt = Number.isInteger(cell.value) ? '#,##0' : '#,##0.00';
      }
    });
  }

  sheet.addRow([]);
  for (const summary of payload.summaryLines) {
    const r = sheet.addRow([summary.label, summary.value]);
    r.font = { bold: true };
  }

  sheet.columns.forEach((col) => {
    col.width = 18;
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function buildExportPdfBuffer(payload: ExportTablePayload): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const isWide = payload.headers.length > 5;
    const doc = new PDFDocument({
      size: 'A4',
      layout: isWide ? 'landscape' : 'portrait',
      margin: 32,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const regularFontPath = path.join(
      fontsDir,
      payload.lang === 'hi' ? 'NotoSansDevanagari-Regular.ttf' : 'NotoSans-Regular.ttf'
    );
    const boldFontPath = path.join(
      fontsDir,
      payload.lang === 'hi' ? 'NotoSansDevanagari-Bold.ttf' : 'NotoSans-Bold.ttf'
    );

    const hasCustomRegular = fs.existsSync(regularFontPath);
    const hasCustomBold = fs.existsSync(boldFontPath);
    if (hasCustomRegular) doc.registerFont('BodyFont', regularFontPath);
    if (hasCustomBold) doc.registerFont('BoldFont', boldFontPath);

    const bodyFont = hasCustomRegular ? 'BodyFont' : 'Helvetica';
    const boldFont = hasCustomBold ? 'BoldFont' : 'Helvetica-Bold';

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const startX = doc.page.margins.left;

    // Header with school logo & branding
    let headerTopY = doc.y;
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, startX, headerTopY, { width: 46, height: 46 });
    }
    const textX = fs.existsSync(logoPath) ? startX + 56 : startX;
    doc.font(boldFont).fontSize(13).fillColor('#31358E').text('Anshul Vidhya Mandir Higher Secondary School', textX, headerTopY);
    doc.font(boldFont).fontSize(10).fillColor('#1F2937').text('Anshul – Drive App  |  C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.)', textX);
    doc.font(bodyFont).fontSize(9).fillColor('#4B5563').text(payload.reportTitle, textX);
    if (payload.vehicleLabel) doc.text(payload.vehicleLabel, textX);
    doc.text(`${payload.periodLabel}   •   ${payload.generatedDateLabel}`, textX);

    doc.moveDown(0.8);
    doc.moveTo(startX, doc.y).lineTo(startX + pageWidth, doc.y).strokeColor('#31358E').lineWidth(1).stroke();
    doc.moveDown(0.6);

    const colCount = payload.headers.length;
    const colWidth = pageWidth / colCount;
    const rowHeight = 22;

    const drawTableRow = (cells: Array<string | number | null>, isHeader: boolean, isAlt: boolean) => {
      if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom - 20) {
        doc.addPage();
      }
      const y = doc.y;
      if (isHeader) {
        doc.rect(startX, y, pageWidth, rowHeight).fill('#31358E');
      } else if (isAlt) {
        doc.rect(startX, y, pageWidth, rowHeight).fill('#F3F4F6');
      }

      doc
        .font(isHeader ? boldFont : bodyFont)
        .fontSize(isWide ? 8 : 9)
        .fillColor(isHeader ? '#FFFFFF' : '#1F2937');

      for (let i = 0; i < colCount; i++) {
        const raw = cells[i];
        const text = raw === null || raw === undefined ? 'N/A' : String(raw);
        doc.text(text, startX + i * colWidth + 4, y + 6, {
          width: colWidth - 8,
          height: rowHeight - 6,
          ellipsis: true,
        });
      }
      doc.y = y + rowHeight;
    };

    drawTableRow(payload.headers, true, false);
    payload.rows.forEach((row, idx) => drawTableRow(row, false, idx % 2 === 1));

    doc.moveDown(0.8);
    doc.font(boldFont).fontSize(10).fillColor('#31358E');
    for (const s of payload.summaryLines) {
      if (doc.y + 18 > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
      }
      doc.text(`${s.label}: ${s.value}`, startX);
    }

    doc.end();
  });
}
