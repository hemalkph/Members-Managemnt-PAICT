import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { chosenTwice, hallFor, matchRow, newStudentNo, parseMarksFile, parseMarksSheets, planMarks, type MarkFileRow, type Settled } from "@/lib/marks/import";
import { parseDetailsFile } from "@/lib/marks/parse-details";
import { DEFAULT_GRADES, DEFAULT_PASS, scoreRow } from "@/lib/marks/score";
import { entryOf, type Part, type SheetRow, type StudentLite } from "@/lib/marks/types";

const parts: Part[] = [
  { id: "m", name: "MCQ", max: 50, kind: "mcq" },
  { id: "s", name: "SE & Essay", max: 50, kind: "essay" },
];
const HEAD = ["#", "NAME", "Student ID", "MCQ\n(/50)", "Essay\n(/50)", "Total\n(/100)", "Percentage", "Grade", "Status", "Remarks", "E-Mail Address"];
const read = (...rows: string[][]) =>
  parseMarksSheets([{ name: "All Marks", rows: [["Config", "", "MCQ Max:", "50"], HEAD, ...rows] }, { name: "Summary", rows: [["Metric", "Value"]] }], parts);
const student = (no: string | null, name: string, year = 2027): StudentLite => ({ id: name, no, name, district: "", year, centreId: null, toCheck: false });

describe("reading the marks workbook", () => {
  test("takes names, IDs, emails, marks and remarks, and no worked out columns", () => {
    const file = read(["1", " Anna  Perera ", "990001", "22", "18.75", "40.75", "40.75", "D", "Fail", "Universe", "Anna@Example.test"]);
    expect(file.rows).toEqual([
      { rowNo: 3, name: "Anna Perera", no: "990001", email: "anna@example.test", remark: "Universe", marks: { m: 22, s: 18.75 } },
    ]);
    expect(file.problems).toEqual([]);
  });
  test("keeps a blank mark as blank and skips lines that only have a number", () => {
    const file = read(["1", "Anna", "", "30", "", "", "", "", "", ""], ["2", "", "", "", "", "0", "", "", "Pending", ""]);
    expect(file.rows.map((r) => r.marks)).toEqual([{ m: 30, s: null }]);
  });
  test("an ID typed in the email column of the old template is an ID, and the other way round", () => {
    const old = [["#", "NAME", "EMAIL", "MCQ", "Essay"], ["1", "Anna", "990001", "1", "2"], ["2", "Bella", "b@example.test", "1", "2"]];
    expect(parseMarksSheets([{ name: "x", rows: old }], parts).rows.map((r) => [r.no, r.email])).toEqual([["990001", ""], ["", "b@example.test"]]);
  });
  test("says what is not a mark, and never takes that paper as not written", () => {
    const file = read(["1", "Anna", "", "51", "abs", "", "", "", "", ""]);
    expect(file.rows[0].marks).toEqual({});
    expect(file.problems).toEqual(["Anna, MCQ 51: The full marks are 50", "Anna, SE & Essay abs: Type a number"]);
  });
  test("rounds the long decimals Excel keeps inside", () => {
    expect(read(["1", "Anna", "", "21.900000000000002", "0.1"]).rows[0].marks).toEqual({ m: 21.9, s: 0.1 });
  });
  test("reads Did not write from our own Excel file as a blank", () => {
    const own = [["Index", "Name", "MCQ", "SE & Essay", "Marks"], ["990001", "Anna", "30", "Did not write", "30"]];
    expect(parseMarksSheets([{ name: "x", rows: own }], parts)).toMatchObject({ rows: [{ no: "990001", marks: { m: 30, s: null } }], problems: [] });
  });
  test("refuses other full marks, a file with no marks column, and one with nobody in it", () => {
    const other = HEAD.map((h) => h.replace("Essay\n(/50)", "Essay\n(/100)"));
    expect(() => parseMarksSheets([{ name: "x", rows: [other, ["1", "Anna", "", "1", "2"]] }], parts)).toThrow("SE & Essay is out of 100 in this file and out of 50 here");
    expect(() => parseMarksSheets([{ name: "x", rows: [["Name", "Email"]] }], parts)).toThrow("This file has no column for MCQ or SE & Essay");
    expect(() => read()).toThrow("There are no marks in this file");
  });
});

describe("finding the student of a row", () => {
  const list = [
    student("990001", "Anna Perera"),
    student("990002", "Bella Silva"),
    student("990003", "Nimal Fernando"),
    student("990004", "Nimal Fernando"),
    student("990005", "Kasun Jayasuriya"),
    student("980001", "Old Student", 2026),
  ];
  const emails = new Map([["anna@example.test", "Anna Perera"], ["bella@example.test", "Bella Silva"]]);
  const find = (more: Partial<MarkFileRow>) => {
    const m = matchRow({ rowNo: 1, name: "", no: "", email: "", remark: "", marks: {}, ...more }, list, emails, 2027);
    return [m.kind, ...m.students.map((s) => s.no)];
  };
  test("an ID or an email with a close name is certain", () => {
    expect(find({ no: "990001", name: "A Perera Anna" })).toEqual(["ready", "990001"]);
    expect(find({ email: "bella@example.test", name: "Bella Sylva" })).toEqual(["ready", "990002"]);
    expect(find({ no: "990001" })).toEqual(["ready", "990001"]);
    expect(find({ no: "980001", name: "Old Student" })).toEqual(["ready", "980001"]);
  });
  test("an ID and an email of two students, another name, or an unknown ID is checked by a person", () => {
    expect(find({ no: "990001", email: "bella@example.test", name: "Anna Perera" })).toEqual(["check", "990001", "990002"]);
    expect(find({ no: "990001", name: "Kasun Jayasuriya" })).toEqual(["check", "990001", "990005"]);
    expect(find({ no: "999999", name: "Kasun Jayasuriya" })).toEqual(["check", "990005"]);
    expect(find({ no: "999999", name: "Qqq Www" })).toEqual(["check"]);
  });
  test("a name alone is never certain", () => {
    expect(find({ name: "kasun  JAYASURIYA" })).toEqual(["suggest", "990005"]);
    expect(find({ name: "Nimal Fernando" })).toEqual(["choose", "990003", "990004"]);
    expect(find({ name: "Kasun Jayasooriya" })).toEqual(["choose", "990005"]);
    expect(find({ name: "Old Student" })).toEqual(["new"]);
    expect(find({ name: "Qqq Www" })).toEqual(["new"]);
  });
});

test("two rows with one student are both named", () => {
  const a = { student: "a" };
  expect([...chosenTwice({ 3: a, 4: { student: "b" }, 5: a, 6: "new", 7: "new", 8: "skip" })]).toEqual([[3, [5]], [5, [3]]]);
});

test("a new student never takes an ID someone has, or the marks would go to that person", () => {
  const known = [student("990001", "Anna")];
  expect(newStudentNo("990001", known)).toBe("");
  expect(newStudentNo("990002", known)).toBe("990002");
  expect(newStudentNo("", known)).toBe("");
});

describe("what the file changes", () => {
  const sheet = (id: string, m: number | "missing" | null, s: number | "missing" | null): SheetRow => {
    const row: SheetRow = { student: student(null, id), sheetId: id, centreId: null, remarks: "", addedBy: null, entries: {} };
    for (const [p, v] of [["m", m], ["s", s]] as const)
      if (v !== null) row.entries[p] = { ...entryOf(row, p), version: 3, status: v === "missing" ? "missing" : "marked", marks: v === "missing" ? null : v };
    return row;
  };
  const line = (id: string, m: number | null | undefined, s: number | null | undefined): Settled => ({
    studentId: id,
    row: { rowNo: 1, name: id, no: "", email: "", remark: "", marks: { ...(m !== undefined && { m }), ...(s !== undefined && { s }) } },
  });
  const rows = new Map([sheet("Anna", null, null), sheet("Bella", 30, 20), sheet("Cara", 10, "missing")].map((r) => [r.student.id, r]));
  const plan = (lines: Settled[], blanks: "missing" | "waiting" = "missing") => planMarks(lines, rows, parts, blanks);

  test("a blank is Did not write, or stays waiting", () => {
    expect(plan([line("Anna", 30, null)]).edits).toEqual([
      { studentId: "Anna", partId: "m", status: "marked", marks: 30, version: 0 },
      { studentId: "Anna", partId: "s", status: "missing", marks: null, version: 0 },
    ]);
    expect(plan([line("Anna", 30, null)], "waiting").edits).toHaveLength(1);
  });
  test("a row with no marks at all changes nothing", () => {
    expect(plan([line("Anna", null, null)])).toEqual({ edits: [], differs: [], same: 0, empty: 1 });
  });
  test("a mark on the desk is kept until someone chooses, and a blank never removes it", () => {
    const { edits, differs, same } = plan([line("Bella", 31, null), line("Cara", 10, 5)]);
    expect(edits).toEqual([]);
    expect(differs.map((d) => [d.studentId, d.partId, d.marks, d.version, d.desk.marks])).toEqual([["Bella", "m", 31, 3, 30], ["Cara", "s", 5, 3, null]]);
    expect(same).toBe(1);
  });
  test("a student who is not on the exam yet", () => {
    expect(plan([line("Dina", 0, 1)]).edits).toHaveLength(2);
  });
  test("a cell that is not a mark is left alone", () => {
    expect(plan([line("Anna", undefined, 4)]).edits.map((e) => e.partId)).toEqual(["s"]);
  });
});

test("a remark that names a hall finds it, and no remark is Online", () => {
  const centres = [{ id: "u", name: "Universe - Homagama", active: true }, { id: "v", name: "Vidula - Horana", active: true }, { id: "o", name: "Online", active: true }];
  expect(["Universe", "vidula ", "", "Came late", "a"].map((r) => hallFor(r, centres))).toEqual(["u", "v", "o", null, null]);
});

// The owner's own files, on their own computer only. Nothing about a student is printed.
const { MARKS_FILE, DETAILS_FILE } = process.env;
test.runIf(MARKS_FILE && DETAILS_FILE)("the real files", async () => {
  const open = (path: string) => {
    const b = readFileSync(path);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  const file = await parseMarksFile(MARKS_FILE!, open(MARKS_FILE!), parts);
  const details = await parseDetailsFile(DETAILS_FILE!, open(DETAILS_FILE!));
  const list = details.rows.map((r) => ({ ...student(r.studentNo || null, r.name, r.year), id: r.email }));
  const emails = new Map(list.map((s) => [s.id, s.id]));
  const kinds: Record<string, number> = {};
  for (const r of file.rows) {
    const { kind } = matchRow(r, list, emails, 2027);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
  }
  const grades: Record<string, number> = {};
  for (const r of file.rows) {
    const row: SheetRow = { student: student(null, "x"), sheetId: "x", centreId: null, remarks: "", addedBy: null, entries: {} };
    for (const p of parts) row.entries[p.id] = { ...entryOf(row, p.id), status: r.marks[p.id] === null ? "missing" : "marked", marks: r.marks[p.id] ?? null };
    const g = scoreRow(row, { parts, grades: DEFAULT_GRADES, passPercent: DEFAULT_PASS }).grade ?? "none";
    grades[g] = (grades[g] ?? 0) + 1;
  }
  const single = file.rows.filter((r) => Object.values(r.marks).filter((m) => m !== null).length === 1).length;
  console.log({ rows: file.rows.length, problems: file.problems.length, single, kinds, grades });
  expect({ rows: file.rows.length, single, kinds, grades }).toEqual({
    rows: 72, single: 37, kinds: { ready: 55, check: 2, suggest: 6, choose: 3, new: 6 }, grades: { A: 5, B: 12, C: 8, S: 17, F: 30 },
  });
});
