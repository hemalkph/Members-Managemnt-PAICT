import { expect, test } from "vitest";
import { inChunks, planImport, toImportRow, type ImportOutcome } from "@/lib/marks/details-import";
import type { DetailRow } from "@/lib/marks/parse-details";

const row = (rowNo: number): DetailRow => ({
  rowNo,
  name: `Student ${rowNo}`,
  email: `s${rowNo}@example.test`,
  studentNo: "",
  year: 2027,
  district: "",
  papers: null,
});

test("an upload is sorted into what a person needs to read", () => {
  const rows = [2, 3, 4, 5, 6, 7].map(row);
  const outcomes: ImportOutcome[] = [
    { row_no: 2, outcome: "new", changes: {} },
    { row_no: 3, outcome: "updated", changes: { papers_written: [1, 2] } },
    { row_no: 4, outcome: "updated", changes: { student_no: [null, "990004"], papers_written: [1, 2] } },
    { row_no: 5, outcome: "look", changes: { reason: "No email" } },
    { row_no: 7, outcome: "updated", changes: { to_check: [true, false], email: [null, "s7@example.test"] } },
  ];
  const plan = planImport(rows, outcomes);
  expect(plan.fresh.map((r) => r.rowNo)).toEqual([2]);
  expect(plan.papersOnly.map((r) => r.rowNo)).toEqual([3]);
  expect(plan.changed.map((c) => [c.row.rowNo, c.changes])).toEqual([
    [
      4,
      [
        ["Student ID", "", "990004"],
        ["Papers written", "1", "2"],
      ],
    ],
    [7, [["Email", "", "s7@example.test"]]],
  ]);
  expect(plan.look).toEqual([{ row: row(5), reason: "No email" }]);
  expect(plan.same).toBe(1);
  // Each saved row goes back with the changes that were read.
  expect(toImportRow(row(3), plan.seen).seen).toEqual({ papers_written: [1, 2] });
  expect(toImportRow(row(2), plan.seen).seen).toEqual({});
  expect(toImportRow(row(2)).seen).toBeUndefined();
});

test("rows are sent in parts, and nothing is lost", () => {
  expect(inChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(inChunks([], 2)).toEqual([]);
});
