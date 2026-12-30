// Only for the browser: on the server exceljs asks for packages that are not installed, and the build stops.
import { listOf, type LabelDoc } from "@/lib/post/label-set";

/** A set's list as an Excel file. exceljs is large, so it loads only when somebody asks for one. */
export async function listExcel(doc: LabelDoc, tray?: number): Promise<Uint8Array<ArrayBuffer>> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Labels", { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  sheet.columns = [9, 28, 44, 18, 14, 14, 26, 20, 40].map((width) => ({ width, style: { numFmt: "@", alignment: { vertical: "top" as const, wrapText: true } } }));
  const rows = listOf(doc, tray);
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: rows[0].length } };
  return new Uint8Array(await book.xlsx.writeBuffer());
}
