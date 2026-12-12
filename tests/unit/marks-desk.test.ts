import { describe, expect, test } from "vitest";
import { applyChanges, applyResults, mergeRows, overlayRows, toRows, type Changes } from "@/lib/marks/desk";
import { EMPTY_BOX, queue, settle, take, type Edit } from "@/lib/marks/outbox";
import { entryOf, type SaveResult, type SheetRow, type StudentLite } from "@/lib/marks/types";

const student = (id: string): StudentLite => ({ id, no: id, name: `Student ${id}`, district: "", year: 2027, centreId: null, toCheck: false });
const students = new Map(["a", "b", "new"].map((id) => [id, student(id)]));
const entry = (sheet: string, over: object = {}) => ({
  sheet_id: sheet, part_id: "p", status: "marked" as const, marks: 10, version: 1, assigned_to: null, assigned_by: null,
  assigned_at: null, marked_by: "x", marked_at: "2026-12-12T00:00:00Z", ...over,
});
const changes = (over: Partial<Changes> = {}): Changes => ({
  now: "t", state: "open", pass_percent: 35, grades: [], parts: [], sheets: [], entries: [], counts: [], sheets_key: "k", ...over,
});
const sheet = (id: string, over: object = {}) => ({ id: `s${id}`, student_id: id, centre_id: null, remarks: "", added_by: null, ...over });
const base = (): SheetRow[] => toRows(changes({ sheets: [sheet("a"), sheet("b")], entries: [entry("sa")] }), students);
const edit = (studentId: string, marks: number, over: Partial<Edit> = {}): Edit => ({
  studentId, partId: "p", status: "marked", marks, version: 0, centreId: null, ...over,
});
const result = (studentId: string, over: Partial<SaveResult> = {}): SaveResult => ({
  studentId, partId: "p", sheetId: `s${studentId}`, status: "marked", marks: 1, version: 1, result: "saved", reason: null, byName: null, ...over,
});

test("the rows are built from what the database sent, and a student who is not known is left out", () => {
  const rows = toRows(changes({ sheets: [sheet("a", { remarks: "Late" }), sheet("gone")], entries: [entry("sa"), entry("sgone")] }), students);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ sheetId: "sa", remarks: "Late", entries: { p: { marks: 10, version: 1, markedBy: "x" } } });
});

describe("marks typed here", () => {
  test("show at once, and only that row changes", () => {
    const rows = base();
    const shown = overlayRows(rows, queue(EMPTY_BOX, edit("b", 30)), students);
    expect(entryOf(shown[1], "p").marks).toBe(30);
    expect(shown[0]).toBe(rows[0]);
    expect(overlayRows(rows, EMPTY_BOX, students)).toBe(rows);
  });

  test("typing in one row does not touch another row that also waits", () => {
    const rows = base();
    const one = queue(EMPTY_BOX, edit("a", 30));
    const first = overlayRows(rows, one, students);
    const second = overlayRows(rows, queue(one, edit("b", 5)), students);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
  });

  test("a student who is not on the exam yet gets a row", () => {
    const shown = overlayRows(base(), queue(EMPTY_BOX, edit("new", 7, { centreId: "c" })), students);
    expect(shown[2]).toMatchObject({ student: { id: "new" }, sheetId: null, centreId: "c", entries: { p: { marks: 7 } } });
  });

  test("a clash and a refused mark keep showing the marker's own mark", () => {
    let box = take(queue(queue(EMPTY_BOX, edit("a", 40)), edit("b", 51)));
    box = settle(box, [result("a", { result: "clash", marks: 12, version: 2 }), result("b", { result: "refused", reason: "x" })]);
    expect(overlayRows(base(), box, students).map((r) => entryOf(r, "p").marks)).toEqual([40, 51]);
  });
});

describe("what comes back", () => {
  test("a saved mark belongs to the marker who typed it, and a new student gets a row", () => {
    const rows = applyResults(base(), [result("b", { marks: 22 }), result("new", { marks: 7 })], [edit("b", 22), edit("new", 7, { centreId: "c" })], "me", students);
    expect(entryOf(rows[1], "p")).toMatchObject({ marks: 22, version: 1, markedBy: "me", assignedTo: "me" });
    expect(rows[2]).toMatchObject({ sheetId: "snew", centreId: "c", addedBy: "me", entries: { p: { marks: 7 } } });
  });

  test("a refused mark changes nothing, a clash brings their mark", () => {
    const rows = base();
    expect(applyResults(rows, [result("a", { result: "refused", marks: 99, version: 0 })], [edit("a", 99)], "me", students)).toBe(rows);
    const [a] = applyResults(rows, [result("a", { result: "clash", marks: 12, version: 2 })], [edit("a", 99)], "me", students);
    expect(entryOf(a, "p")).toMatchObject({ marks: 12, version: 2 });
  });

  test("clearing a mark gives back a paper that was taken by marking it, and keeps one that was given", () => {
    const given = toRows(changes({ sheets: [sheet("a"), sheet("b")], entries: [entry("sa", { assigned_to: "me" }), entry("sb", { assigned_to: "me", assigned_by: "op" })] }), students);
    const clear = (id: string) => result(id, { status: "waiting", marks: null, version: 2 });
    const rows = applyResults(given, [clear("a"), clear("b")], [], "me", students);
    expect(rows.map((r) => entryOf(r, "p").assignedTo)).toEqual([null, "me"]);
    expect(entryOf(rows[0], "p").markedBy).toBeNull();
  });
});

describe("what others did", () => {
  test("their marks, papers, hall and remark arrive, and other rows stay the same", () => {
    const rows = base();
    const next = applyChanges(rows, changes({ entries: [entry("sb", { marks: 44, assigned_to: "y" })], sheets: [sheet("b", { centre_id: "c", remarks: "Late" })] }));
    expect(next[0]).toBe(rows[0]);
    expect(next[1]).toMatchObject({ centreId: "c", remarks: "Late", entries: { p: { marks: 44, assignedTo: "y" } } });
    expect(applyChanges(rows, changes())).toBe(rows);
  });

  test("an answer that was sent before a save never brings the old mark back", () => {
    const rows = applyResults(base(), [result("a", { marks: 20, version: 2 })], [edit("a", 20)], "me", students);
    expect(applyChanges(rows, changes({ entries: [entry("sa")] }))).toBe(rows);
    const fresh = toRows(changes({ sheets: [sheet("a")], entries: [entry("sa")] }), students);
    expect(entryOf(mergeRows(rows, fresh)[0], "p").marks).toBe(20);
  });

  test("a full reload drops students taken off the exam", () => {
    const fresh = toRows(changes({ sheets: [sheet("a")], entries: [entry("sa")] }), students);
    expect(mergeRows(base(), fresh).map((r) => r.student.id)).toEqual(["a"]);
  });
});
