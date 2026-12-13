import { describe, expect, test } from "vitest";
import { driveFileId, parseAnswerSheet, sheetExportUrl } from "@/lib/marks/online-sheet";

const HEAD = "Timestamp,Email Address,FULL NAME,WhatsApp Number ,Sudent Index (ඔබේ අනන්‍යවන අංකය),Upload the paper";
const row = (sent: string, email: string, no: string, file: string) =>
  `${sent},${email},Student Example,0700000000,${no},${file ? `https://drive.google.com/open?id=${file}` : ""}`;

describe("reading the sheet", () => {
  test("finds the columns by their words, cleans the ID and keeps the Drive file", () => {
    const { rows, missing } = parseAnswerSheet(
      [HEAD, row("13/12/2026 10:15:30", " A@Example.test ", "#990001 ", "fileAAAAAAAAAAAA")].join("\n"),
    );
    expect(missing).toEqual([]);
    expect(rows).toEqual([
      {
        row: 2,
        no: "990001",
        email: "a@example.test",
        name: "Student Example",
        file: "fileAAAAAAAAAAAA",
        sent: "2026-12-13T04:45:30.000Z",
      },
    ]);
  });

  test("a day over 12 decides the date order for the whole sheet", () => {
    const { rows } = parseAnswerSheet(
      [HEAD, row("01/02/2026 09:00:00", "a@example.test", "990001", "fileAAAAAAAAAAAA"), row("12/25/2026 09:00:00", "b@example.test", "990002", "fileBBBBBBBBBBBB")].join("\n"),
    );
    expect(rows.map((r) => r.sent?.slice(0, 10))).toEqual(["2026-01-02", "2026-12-25"]);
  });

  test("reports missing columns and skips empty rows", () => {
    const { rows, missing } = parseAnswerSheet("Timestamp,Name\n,\n");
    expect(missing).toEqual(["Email Address", "Index", "Upload"]);
    expect(rows).toEqual([]);
  });

  test("a row without a file or with an odd date still comes through", () => {
    const { rows } = parseAnswerSheet([HEAD, row("yesterday", "a@example.test", "990001", "")].join("\n"));
    expect(rows[0]).toMatchObject({ file: null, sent: null, no: "990001" });
  });
});

describe("links", () => {
  test("a Drive link in either form gives its file id", () => {
    expect(driveFileId("https://drive.google.com/open?id=abcDEF123_-xyz")).toBe("abcDEF123_-xyz");
    expect(driveFileId("https://drive.google.com/file/d/abcDEF123_-xyz/view?usp=drivesdk")).toBe("abcDEF123_-xyz");
    expect(driveFileId("https://example.test/abc")).toBeNull();
  });

  test("the sheet link becomes a CSV link of the same tab", () => {
    const id = "abcdefghijklmnopqrstuvwxyz012345";
    expect(sheetExportUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`)).toBe(
      `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`,
    );
    expect(sheetExportUrl(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=123`)).toBe(
      `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=123`,
    );
    expect(sheetExportUrl("https://example.test/x")).toBeNull();
  });
});
