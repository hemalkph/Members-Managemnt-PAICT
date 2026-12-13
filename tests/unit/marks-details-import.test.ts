import { expect, test } from "vitest";
import { inChunks, planImport, sameNames, toSave, type ImportOutcome } from "@/lib/marks/details-import";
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

/** What the database answered about the rows in the file. */
const updated = (row_no: number, changes: ImportOutcome["changes"]): ImportOutcome => ({ row_no, outcome: "updated", changes });
const NOBODY = new Set<number>();

test("an upload is sorted into new students and students saved already", () => {
  const rows = [2, 3, 4, 5, 6].map(row);
  const plan = planImport(rows, [
    { row_no: 2, outcome: "new", changes: {} },
    updated(3, { papers_written: [1, 2] }),
    updated(4, { student_no: [null, "990004"], papers_written: [1, 2] }),
    { row_no: 5, outcome: "look", changes: { reason: "No email" } },
  ]);
  expect(plan.fresh).toEqual([row(2)]);
  expect(plan.filled).toEqual([{ row: row(4), changes: [["Student ID", "", "990004"]] }]);
  expect(plan.different).toEqual([]);
  expect(plan.look).toEqual([{ row: row(5), reason: "No email" }]);
  expect([plan.saved, plan.papers]).toEqual([3, 2]);
  // Each row goes back with the changes that were read, so nothing else is changed by it.
  expect(toSave(plan, false, NOBODY).map((s) => [s.row.rowNo, s.seen])).toEqual([
    [2, {}],
    [3, { papers_written: [1, 2] }],
    [4, { student_no: [null, "990004"], papers_written: [1, 2] }],
  ]);
});

test("a saved student keeps their name, year and district unless the file's details are asked for", () => {
  const file = { ...row(2), name: "File Example", year: 2028, district: "Kandy" };
  const changes = { full_name: ["Saved Example", "File Example"], exam_year: [2027, 2028], district: ["Galle", "Kandy"] } satisfies ImportOutcome["changes"];
  const plan = planImport([file], [updated(2, changes)]);
  expect(plan.filled).toEqual([]);
  expect(plan.different[0].changes.map(([field]) => field)).toEqual(["Name", "Exam year", "District"]);
  expect(toSave(plan, false, NOBODY)).toEqual([]);
  expect(toSave(plan, true, NOBODY)).toEqual([{ row: file, seen: changes }]);
});

test("an empty detail is filled in while the saved name stays", () => {
  const file = { ...row(2), name: "File Example", studentNo: "990002", district: "Kandy" };
  const plan = planImport([file], [updated(2, { full_name: ["Saved Example", "File Example"], student_no: [null, "990002"], district: ["", "Kandy"] })]);
  expect(plan.filled[0].changes).toEqual([["Student ID", "", "990002"], ["District", "", "Kandy"]]);
  expect(plan.different[0].changes).toEqual([["Name", "Saved Example", "File Example"]]);
  expect(toSave(plan, false, NOBODY)).toEqual([
    { row: { ...file, name: "Saved Example" }, seen: { student_no: [null, "990002"], district: ["", "Kandy"] } },
  ]);
});

test("a student waiting in To check takes the file's details", () => {
  const changes = { full_name: ["S Exampel", "Student 2"], to_check: [true, false] } satisfies ImportOutcome["changes"];
  const plan = planImport([row(2)], [updated(2, changes)]);
  expect(plan.different).toEqual([]);
  expect(plan.filled[0].changes).toEqual([["Name", "S Exampel", "Student 2"], ["To check", "Yes", "No"]]);
  expect(toSave(plan, false, NOBODY)).toEqual([{ row: row(2), seen: changes }]);
});

test("the same file again saves nothing", () => {
  const plan = planImport([2, 3].map(row), []);
  expect(plan.saved).toBe(2);
  expect(toSave(plan, true, NOBODY)).toEqual([]);
});

test("a new student held back for a saved name is not sent", () => {
  const plan = planImport([2, 3].map(row), [2, 3].map((n) => ({ row_no: n, outcome: "new", changes: {} })));
  expect(toSave(plan, false, new Set([3])).map((s) => s.row.rowNo)).toEqual([2]);
});

test("the same name is asked about only when one of the two has no ID", () => {
  const saved = (name: string, no: string | null, year = 2027) => ({ id: name + no, no, name, district: "", year, centreId: null, toCheck: false });
  const file = (rowNo: number, name: string, studentNo: string) => ({ ...row(rowNo), name, studentNo });
  const all = [saved("Nadee  Example", null), saved("Kasun Example", "990001"), saved("Anna Example", null, 2026)];
  const found = sameNames(
    [file(2, "NADEE example", "990412"), file(3, "Kasun Example", "990413"), file(4, "Kasun Example", ""), file(5, "Anna Example", ""), file(6, "மாதிரி", "")],
    [...all, saved("வேறு", null)],
  );
  expect([...found].map(([rowNo, list]) => [rowNo, list.map((s) => s.id)])).toEqual([
    [2, ["Nadee  Examplenull"]],
    [4, ["Kasun Example990001"]],
  ]);
});

test("rows are sent in parts, and nothing is lost", () => {
  expect(inChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(inChunks([], 2)).toEqual([]);
});
