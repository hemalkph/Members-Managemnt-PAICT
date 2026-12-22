import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { AlSheet } from "@/lib/al-results/workbook";
import { writeAlWorkbook } from "@/lib/al-results/workbook-xlsx";

const sheets: AlSheet[] = [
  {
    name: "Top 10",
    title: "Top 10 students",
    tone: "amber",
    intro: ["By Z-score"],
    columns: [
      { header: "Rank", key: "rank", width: 8, format: "rank" },
      { header: "Name", key: "name", width: 32 },
      { header: "ICT", key: "ict", width: 8, format: "grade" },
      { header: "Z-score", key: "z", width: 11, format: "z" },
      { header: "Mobile", key: "mobile", width: 15 },
    ],
    rows: [
      { rank: 1, name: '=HYPERLINK("https://example.test")', ict: "A", z: 1.5, mobile: "0770000001" },
      { rank: 2, name: "Example Two", ict: "F", z: null, mobile: "" },
    ],
  },
  {
    name: "Streams",
    title: "Streams",
    tone: "teal",
    tiles: [{ label: "Students", value: 1200, tone: "blue" }, { label: "ICT A", value: 150, tone: "green" }],
    intro: [],
    columns: [
      { header: "Stream", key: "label", width: 28 },
      { header: "Results", key: "collected", width: 14, format: "int" },
      { header: "ICT A share", key: "share", width: 13, format: "pct" },
    ],
    rows: [{ label: "Commerce", collected: 1200, share: 0.125 }],
    barKey: "collected",
  },
  { name: "Top 50", title: "Top 50 students", tone: "amber", intro: ["No students with a Z-score yet"], columns: [{ header: "Rank", key: "rank", width: 8 }], rows: [] },
];

const readBack = async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await writeAlWorkbook(sheets)) as unknown as ExcelJS.Buffer);
  return book;
};

describe("writeAlWorkbook", () => {
  it("writes each sheet with its lines, a frozen filterable header and number formats", async () => {
    const book = await readBack();
    expect(book.worksheets.map((s) => s.name)).toEqual(["Top 10", "Streams", "Top 50"]);

    const top = book.getWorksheet("Top 10")!;
    expect([top.getCell("A1").value, top.getCell("A2").value]).toEqual(["Top 10 students", "By Z-score"]);
    // The table starts after the lines and one blank row.
    expect((top.getRow(4).values as unknown[]).slice(1)).toEqual(["Rank", "Name", "ICT", "Z-score", "Mobile"]);
    expect(top.autoFilter).toBe("A4:E6");
    expect(top.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(top.getCell("D5").value).toBe(1.5);
    expect(top.getCell("D5").numFmt).toBe("0.0000");
    expect(top.getCell("D6").value).toBeNull();
    expect(top.getColumn(2).width).toBe(32);

    const streams = book.getWorksheet("Streams")!;
    // The coloured boxes sit between the title and the table.
    expect([streams.getCell("A3").value, streams.getCell("A4").value]).toEqual(["Students", 1200]);
    expect([streams.getCell("B3").value, streams.getCell("B4").value]).toEqual(["ICT A", 150]);
    expect(streams.getCell("A6").value).toBe("Stream");
    expect(streams.getCell("B7").numFmt).toBe("#,##0");
    expect(streams.getCell("C7").numFmt).toBe("0.0%");
  });

  it("keeps text as text, so a name can't run as a formula and phones keep their first 0", async () => {
    const top = (await readBack()).getWorksheet("Top 10")!;
    expect(top.getCell("B5").type).toBe(ExcelJS.ValueType.String);
    expect(top.getCell("B5").value).toBe('=HYPERLINK("https://example.test")');
    expect(top.getCell("E5").value).toBe("0770000001");
  });

  it("colours tabs, titles, grades and the first three ranks", async () => {
    const book = await readBack();
    const fill = (cell: ExcelJS.Cell) => (cell.fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb;
    const top = book.getWorksheet("Top 10")!;
    const streams = book.getWorksheet("Streams")!;
    expect(top.properties.tabColor.argb).not.toBe(streams.properties.tabColor.argb);
    // The title band runs the full width of the table.
    expect(fill(top.getCell("A1"))).toBeTruthy();
    expect(fill(top.getCell("E1"))).toBe(fill(top.getCell("A1")));
    const [a, f, first, second] = ["C5", "C6", "A5", "A6"].map((at) => fill(top.getCell(at)));
    expect(new Set([a, f, first, second]).size).toBe(4);
    expect(a).toBeTruthy();
    // Stripes leave the coloured columns alone.
    const refs = (top as unknown as { conditionalFormattings: { ref: string }[] }).conditionalFormattings.map((c) => c.ref);
    expect(refs).toContain("B5:B6 D5:E6");
  });
});
