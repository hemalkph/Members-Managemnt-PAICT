import type { AlSheet, AlSheetColumn } from "@/lib/al-results/workbook";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";

const FORMATS: Record<NonNullable<AlSheetColumn["format"]>, string> = { z: "0.0000", int: "#,##0", pct: "0.0%" };
const HEADER_FILL = "FFE3EEFC";
const BAR_BLUE = "FF7DB2F5";

/** Turns the sheets into .xlsx bytes. exceljs is large, so it loads only when someone exports. */
export async function writeAlWorkbook(sheets: AlSheet[]): Promise<Uint8Array<ArrayBuffer>> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = PAYSLIP_ORGANISATION;
  book.lastModifiedBy = PAYSLIP_ORGANISATION;

  for (const sheet of sheets) {
    const headerRow = sheet.intro.length > 0 ? sheet.intro.length + 2 : 1;
    const lastRow = headerRow + sheet.rows.length;
    const ws = book.addWorksheet(sheet.name, { views: [{ state: "frozen", ySplit: headerRow }] });

    sheet.intro.forEach((line, i) => {
      ws.getCell(i + 1, 1).value = line;
    });

    const header = ws.getRow(headerRow);
    sheet.columns.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.width;
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = { name: "Calibri", size: 11, bold: true };
      if (c.format) cell.alignment = { horizontal: "right" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    });

    sheet.rows.forEach((r, i) => {
      const line = ws.getRow(headerRow + 1 + i);
      sheet.columns.forEach((c, j) => {
        const value = r[c.key];
        if (value === null || value === undefined || value === "") return;
        const cell = line.getCell(j + 1);
        // Text goes in as a text cell, never a formula, so a name such as "=1+1" is harmless.
        cell.value = value;
        if (c.format) cell.numFmt = FORMATS[c.format];
      });
    });

    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: lastRow, column: sheet.columns.length } };

    const bar = sheet.columns.findIndex((c) => c.key === sheet.barKey);
    if (bar >= 0 && sheet.rows.length > 0) {
      const letter = ws.getColumn(bar + 1).letter;
      const rule = {
        type: "dataBar",
        priority: 1,
        cfvo: [{ type: "num", value: 0 }, sheet.columns[bar].format === "pct" ? { type: "num", value: 1 } : { type: "max" }],
        color: { argb: BAR_BLUE },
        gradient: false,
      };
      // exceljs writes the colour but leaves it out of its types.
      ws.addConditionalFormatting({
        ref: `${letter}${headerRow + 1}:${letter}${lastRow}`,
        rules: [rule as unknown as import("exceljs").DataBarRuleType],
      });
    }
  }

  return new Uint8Array(await book.xlsx.writeBuffer());
}
