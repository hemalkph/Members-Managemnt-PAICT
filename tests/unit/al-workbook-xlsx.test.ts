import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { AlSheet } from "@/lib/al-results/workbook";
import { writeAlWorkbook } from "@/lib/al-results/workbook-xlsx";

const sheets: AlSheet[] = [
  {
    name: "Top 10",
    intro: ["By Z-score"],
    columns: [
      { header: "Rank", key: "rank", width: 8, format: "int" },
      { header: "Name", key: "name", width: 32 },
      { header: "Z-score", key: "z", width: 11, format: "z" },
      { header: "Mobile", key: "mobile", width: 15 },
    ],
    rows: [
      { rank: 1, name: '=HYPERLINK("https://example.test")', z: 1.5, mobile: "0770000001" },
      { rank: 2, name: "Example Two", z: null, mobile: "" },
    ],
  },
  {
    name: "Streams",
    intro: [],
    columns: [
      { header: "Stream", key: "label", width: 28 },
      { header: "Results", key: "collected", width: 14, format: "int" },
      { header: "ICT A share", key: "share", width: 13, format: "pct" },
    ],
    rows: [{ label: "Commerce", collected: 1200, share: 0.125 }],
    barKey: "collected",
  },
  { name: "Top 50", intro: ["No students with a Z-score yet"], columns: [{ header: "Rank", key: "rank", width: 8 }], rows: [] },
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
    expect(top.getCell("A1").value).toBe("By Z-score");
    // The table starts after the lines and one blank row.
    expect((top.getRow(3).values as unknown[]).slice(1)).toEqual(["Rank", "Name", "Z-score", "Mobile"]);
    expect(top.autoFilter).toBe("A3:D5");
    expect(top.views[0]).toMatchObject({ state: "frozen", ySplit: 3 });
    expect(top.getCell("C4").value).toBe(1.5);
    expect(top.getCell("C4").numFmt).toBe("0.0000");
    expect(top.getCell("C5").value).toBeNull();
    expect(top.getColumn(2).width).toBe(32);

    const streams = book.getWorksheet("Streams")!;
    expect(streams.getCell("A1").value).toBe("Stream");
    expect(streams.getCell("B2").numFmt).toBe("#,##0");
    expect(streams.getCell("C2").numFmt).toBe("0.0%");
  });

  it("keeps text as text, so a name can't run as a formula and phones keep their first 0", async () => {
    const top = (await readBack()).getWorksheet("Top 10")!;
    expect(top.getCell("B4").type).toBe(ExcelJS.ValueType.String);
    expect(top.getCell("B4").value).toBe('=HYPERLINK("https://example.test")');
    expect(top.getCell("D4").value).toBe("0770000001");
  });
});
