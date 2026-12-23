import type { DataValidation, Fill, Font, Worksheet } from "exceljs";
import type { AlSheet, AlSheetColumn, AlSheetTone } from "@/lib/al-results/workbook";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";

const FORMATS: Partial<Record<NonNullable<AlSheetColumn["format"]>, string>> = {
  z: "0.0000",
  int: "#,##0",
  dec: "#,##0.0",
  pct: "0.0%",
  rank: "0",
};

// Every text and fill pair here reads clearly on screen and on paper.
const TONES: Record<AlSheetTone, { main: string; bar: string; tint: string }> = {
  blue: { main: "185FA5", bar: "85B7EB", tint: "E6F1FB" },
  green: { main: "3B6D11", bar: "97C459", tint: "EAF3DE" },
  amber: { main: "B45309", bar: "FAC775", tint: "FAEEDA" },
  teal: { main: "0F6E56", bar: "5DCAA5", tint: "E1F5EE" },
  purple: { main: "534AB7", bar: "AFA9EC", tint: "EEEDFE" },
  gray: { main: "5E5E5E", bar: "B3B3B3", tint: "F4F4F4" },
  red: { main: "A32D2D", bar: "F09595", tint: "FCEBEB" },
};
const BAND = "042C53";
const BAND_TEXT = "E6F1FB";
const GRADES: Record<string, [fill: string, text: string]> = {
  A: ["C0DD97", "173404"],
  B: ["B5D4F4", "042C53"],
  C: ["FAC775", "412402"],
  S: ["CECBF6", "26215C"],
  F: ["F7C1C1", "501313"],
  AB: ["D1D1D1", "2C2C2C"],
};
// Gold, silver, bronze.
const RANKS: Record<number, [fill: string, text: string]> = {
  1: ["FFD54A", "412402"],
  2: ["D1D1D1", "2C2C2C"],
  3: ["E8B08A", "4A1B0C"],
};

const argb = (hex: string) => `FF${hex}`;
const solid = (hex: string): Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } });
/** Text inside a formula. */
const quoted = (text: string) => `"${text.replaceAll('"', '""')}"`;
const font = (hex: string, more: Partial<Font> = {}): Partial<Font> => ({
  name: "Calibri",
  size: 11,
  color: { argb: argb(hex) },
  ...more,
});

/** Turns the sheets into .xlsx bytes. exceljs is large, so it loads only when someone exports. */
export async function writeAlWorkbook(sheets: AlSheet[]): Promise<Uint8Array<ArrayBuffer>> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = PAYSLIP_ORGANISATION;
  book.lastModifiedBy = PAYSLIP_ORGANISATION;

  for (const sheet of sheets) {
    const tone = TONES[sheet.tone];
    const width = Math.max(sheet.columns.length, sheet.tiles?.length ?? 0);
    const tilesRow = sheet.tiles ? sheet.intro.length + 3 : null;
    const picked = sheet.columns.findIndex((c) => c.choices);
    const countsRow = picked >= 0 && sheet.rows.length > 0 ? sheet.intro.length + 2 : null;
    const headerRow = sheet.intro.length + 3 + (tilesRow ? 3 : 0) + (countsRow ? 1 : 0);
    const lastRow = headerRow + sheet.rows.length;
    const ws = book.addWorksheet(sheet.name, {
      properties: { tabColor: { argb: argb(tone.main) } },
      // A sheet with number boxes scrolls as a whole; freezing them would fill a phone screen.
      views: [tilesRow ? { showGridLines: false } : { state: "frozen", ySplit: headerRow, showGridLines: false }],
      pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    ws.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;

    [sheet.title, ...sheet.intro].forEach((text, i) => {
      for (let c = 1; c <= width; c++) ws.getCell(i + 1, c).fill = solid(BAND);
      const cell = ws.getCell(i + 1, 1);
      cell.value = text;
      cell.font = i === 0 ? font("FFFFFF", { size: 16, bold: true }) : font(BAND_TEXT);
      if (i === 0) {
        ws.getRow(1).height = 28;
        cell.alignment = { vertical: "middle" };
      }
    });

    if (countsRow) {
      const { choices } = sheet.columns[picked];
      const letter = ws.getColumn(picked + 1).letter;
      const cells = `$${letter}$${headerRow + 1}:$${letter}$${lastRow}`;
      for (let c = 1; c <= width; c++) ws.getCell(countsRow, c).fill = solid(BAND);
      const cell = ws.getCell(countsRow, 1);
      // Counted by Excel, so the numbers follow what is picked.
      cell.value = {
        formula: choices!.map((c) => `"${c.value}: "&COUNTIF(${cells},"${c.value}")`).join('&"     "&'),
        result: choices!
          .map((c) => `${c.value}: ${sheet.rows.filter((r) => r[sheet.columns[picked].key] === c.value).length}`)
          .join("     "),
      };
      cell.font = font("FFFFFF", { bold: true });
    }

    sheet.tiles?.forEach((tile, i) => {
      const colours = TONES[tile.tone];
      const label = ws.getCell(tilesRow!, i + 1);
      const value = ws.getCell(tilesRow! + 1, i + 1);
      label.value = tile.label;
      label.font = font("FFFFFF");
      value.value = tile.value;
      value.numFmt = "#,##0";
      value.font = font("FFFFFF", { size: 20, bold: true });
      for (const cell of [label, value]) {
        cell.fill = solid(colours.main);
        cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
        cell.border = { left: { style: "thick", color: { argb: argb("FFFFFF") } } };
      }
      ws.getRow(tilesRow!).height = 22;
      ws.getRow(tilesRow! + 1).height = 34;
    });

    const header = ws.getRow(headerRow);
    header.height = 22;
    const centred = (c: AlSheetColumn) => c.format === "grade" && c.width < 20;
    sheet.columns.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.width;
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = font("FFFFFF", { bold: true });
      cell.fill = solid(tone.main);
      cell.alignment = {
        vertical: "middle",
        horizontal: centred(c) ? "center" : c.format && c.format !== "grade" ? "right" : "left",
      };
    });

    sheet.rows.forEach((r, i) => {
      const line = ws.getRow(headerRow + 1 + i);
      sheet.columns.forEach((c, j) => {
        const value = r[c.key];
        if (value === null || value === undefined || value === "") return;
        const cell = line.getCell(j + 1);
        if (typeof value === "object") {
          // A formula, since links kept beside the cells can stay behind when the sheet is sorted.
          cell.value = { formula: `HYPERLINK(${quoted(value.href)},${quoted(value.text)})`, result: value.text };
          cell.font = font(TONES.blue.main, { underline: true });
          return;
        }
        // Text goes in as a text cell, never a formula, so a name such as "=1+1" is harmless.
        cell.value = value;
        const numFmt = c.format && FORMATS[c.format];
        if (numFmt) cell.numFmt = numFmt;
        const colours =
          c.format === "grade" ? GRADES[String(value).trim().toUpperCase()] : c.format === "rank" ? RANKS[Number(value)] : null;
        if (colours) {
          cell.fill = solid(colours[0]);
          cell.font = font(colours[1], { bold: true });
          if (centred(c)) cell.alignment = { horizontal: "center" };
        }
      });
    });

    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: lastRow, column: sheet.columns.length } };
    if (sheet.rows.length > 0) {
      addBars(ws, sheet, headerRow + 1, lastRow, tone.bar);
      addStripes(ws, sheet, headerRow + 1, lastRow, tone.tint);
      addChoices(ws, sheet, headerRow + 1, lastRow);
    }
  }

  return new Uint8Array(await book.xlsx.writeBuffer());
}

function addBars(ws: Worksheet, sheet: AlSheet, first: number, last: number, colour: string) {
  const at = sheet.columns.findIndex((c) => c.key === sheet.barKey);
  if (at < 0) return;
  const letter = ws.getColumn(at + 1).letter;
  const rule = {
    type: "dataBar",
    priority: 1,
    cfvo: [{ type: "num", value: 0 }, sheet.columns[at].format === "pct" ? { type: "num", value: 1 } : { type: "max" }],
    color: { argb: argb(colour) },
    gradient: false,
  };
  // exceljs writes the colour but leaves it out of its types.
  ws.addConditionalFormatting({
    ref: `${letter}${first}:${letter}${last}`,
    rules: [rule as unknown as import("exceljs").DataBarRuleType],
  });
}

/** The dropdown, with rules so a cell changes colour when another choice is picked. */
function addChoices(ws: Worksheet, sheet: AlSheet, first: number, last: number) {
  sheet.columns.forEach((c, i) => {
    if (!c.choices) return;
    const letter = ws.getColumn(i + 1).letter;
    const ref = `${letter}${first}:${letter}${last}`;
    // One range: set cell by cell, exceljs writes ranges that overlap, and Excel calls the file damaged.
    // It leaves this out of its types.
    (ws as unknown as { dataValidations: { add(ref: string, rule: DataValidation): void } }).dataValidations.add(ref, {
      type: "list",
      allowBlank: true,
      formulae: [`"${c.choices.map((x) => x.value).join(",")}"`],
      showErrorMessage: true,
      errorTitle: c.header,
      error: "Choose one from the list",
    });
    ws.addConditionalFormatting({
      ref,
      rules: c.choices.map((choice, n) => ({
        type: "cellIs",
        operator: "equal",
        priority: 3 + n,
        formulae: [`"${choice.value}"`],
        style: {
          font: { color: { argb: argb(TONES[choice.tone].main) } },
          fill: { type: "pattern", pattern: "solid", bgColor: { argb: argb(TONES[choice.tone].tint) } },
        },
      })),
    });
  });
}

/** A rule rather than fixed colours, so the stripes stay even after the sheet is sorted. */
function addStripes(ws: Worksheet, sheet: AlSheet, first: number, last: number, colour: string) {
  // Runs of columns without colours of their own, since a stripe would cover those.
  const runs: [number, number][] = [];
  sheet.columns.forEach((c, i) => {
    if (c.format === "grade" || c.format === "rank" || c.choices) return;
    const run = runs.at(-1);
    if (run && run[1] === i) run[1] = i + 1;
    else runs.push([i + 1, i + 1]);
  });
  if (runs.length === 0) return;
  const letter = (n: number) => ws.getColumn(n).letter;
  ws.addConditionalFormatting({
    ref: runs.map(([a, b]) => `${letter(a)}${first}:${letter(b)}${last}`).join(" "),
    rules: [
      {
        type: "expression",
        priority: 2,
        formulae: [`MOD(ROW(),2)=${(first + 1) % 2}`],
        style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: argb(colour) } } },
      },
    ],
  });
}
