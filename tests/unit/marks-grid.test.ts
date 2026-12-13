import { describe, expect, test } from "vitest";
import { filterRows, type GridFilter } from "@/lib/marks/grid";
import { parsePaste, pasteTargets } from "@/lib/marks/paste";
import { countGap, freeStudents, markersFor, parseIdList, splitCounts, teamProgress } from "@/lib/marks/team";
import { entryOf, type Entry, type ExamConfig, type SheetRow, type TeamMember } from "@/lib/marks/types";

const parts: ExamConfig["parts"] = [
  { id: "m", name: "MCQ", max: 50, kind: "mcq" },
  { id: "e", name: "SE & Essay", max: 50, kind: "essay" },
];
const row = (no: string | null, name: string, entries: Record<string, Partial<Entry>> = {}, more: Partial<SheetRow> = {}): SheetRow => {
  const bare: SheetRow = {
    student: { id: name, no, name, district: "", year: 2027, centreId: null, toCheck: false },
    sheetId: `s-${name}`,
    centreId: "hall",
    remarks: "",
    addedBy: null,
    entries: {},
    ...more,
  };
  return { ...bare, entries: Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, { ...entryOf(bare, id), ...e }])) };
};
const done = (marks: number, by = "x", at = "2026-12-12T08:00:00Z"): Partial<Entry> => ({ status: "marked", marks, markedBy: by, markedAt: at, assignedTo: by });
const missing: Partial<Entry> = { status: "missing", markedBy: "x" };

describe("pasting a column", () => {
  test("reads lines from Excel, with blanks left alone", () => {
    expect(parsePaste("30\r\n\r\n21,5\r\n 7 \r\n", 50)).toEqual({ values: [30, null, 21.5, 7], bad: [] });
  });
  test("names the lines that are not marks", () => {
    expect(parsePaste("51\nabs\n10", 50)).toEqual({ values: [null, null, 10], bad: [1, 2] });
  });
  test("takes the first column when several are pasted", () => {
    expect(parsePaste("10\t20\n11\t21", 50).values).toEqual([10, 11]);
  });
});

describe("where pasted marks go", () => {
  test("to the students who were there when it was pasted, also when someone is added above them since", () => {
    const [amaya, binara, zara] = ["Amaya", "Binara", "Zara"].map((n) => row("1", n));
    const ids = ["Binara", "Zara"];
    const now = new Map([amaya, binara, zara].map((r) => [r.student.id, r]));
    expect(pasteTargets([10, 20, 30], ids, now)).toEqual({ pairs: [{ row: binara, marks: 10 }, { row: zara, marks: 20 }], past: 1 });
  });
  test("a blank line and a student taken off since are left out", () => {
    const zara = row("1", "Zara");
    expect(pasteTargets([10, null, 30], ["Gone", "Binara", "Zara"], new Map([["Zara", zara]]))).toEqual({ pairs: [{ row: zara, marks: 30 }], past: 0 });
  });
});

describe("the list", () => {
  const rows = [
    row(null, "Zara", {}, { student: { id: "Zara", no: null, name: "Zara", district: "", year: 2027, centreId: null, toCheck: true } }),
    row("990003", "Cara", { m: done(30, "me") }),
    row("990001", "Anna", { m: done(30), e: done(20) }, { centreId: "online" }),
    row("990002", "Bella", { m: done(10), e: missing }),
    row("990004", "Dina", { m: { assignedTo: "me" } }),
    row("990005", "Ella", { m: missing, e: missing }),
  ];
  const names = (filter: GridFilter, more: { centreId?: string; q?: string } = {}) =>
    filterRows(rows, { filter, centreId: null, q: "", me: "me", config: { parts }, ...more }).map((r) => r.student.name);

  test.each<[GridFilter, string[]]>([
    ["all", ["Anna", "Bella", "Cara", "Dina", "Ella", "Zara"]],
    ["mine", ["Cara", "Dina"]],
    ["waiting", ["Cara", "Dina", "Zara"]],
    ["partial", ["Cara"]],
    ["done", ["Anna", "Bella", "Ella"]],
    ["missing", ["Bella", "Ella"]],
    ["check", ["Zara"]],
  ])("%s", (filter, expected) => expect(names(filter)).toEqual(expected));

  test("a hall and a search narrow it", () => {
    expect(names("all", { centreId: "online" })).toEqual(["Anna"]);
    expect(names("all", { q: "0002" })).toEqual(["Bella"]);
    expect(names("all", { q: "el" })).toEqual(["Bella", "Ella"]);
  });
});

describe("the team", () => {
  const rows = [
    row("1", "Anna", { m: done(30, "x", "2026-12-12T08:00:00Z"), e: { assignedTo: "y" } }),
    row("2", "Bella", { m: done(40, "x", "2026-12-12T09:00:00Z"), e: missing }),
    row("3", "Cara", { m: { assignedTo: "x" } }),
  ];
  test("counts given, done and the last mark for each person and paper", () => {
    const p = teamProgress(rows, parts);
    expect(p.find((x) => x.userId === "x" && x.partId === "m")).toEqual({ userId: "x", partId: "m", given: 3, done: 2, lastAt: "2026-12-12T09:00:00Z" });
    expect(p.find((x) => x.userId === "y" && x.partId === "e")).toMatchObject({ given: 1, done: 0, lastAt: null });
    expect(p.find((x) => x.userId === null && x.partId === "e")).toMatchObject({ given: 1 });
  });

  test("reads a list of IDs and names the unknown ones once", () => {
    const students = rows.map((r) => ({ ...r.student, no: `99000${r.student.no}` }));
    expect(parseIdList("990001, 990002\n990009 990001;990009", students)).toEqual({ found: ["Anna", "Bella"], unknown: ["990009"] });
  });

  test("only markers of every hall in the list can be given the papers", () => {
    const member = (id: string, halls: string[] | null, canEdit = true): TeamMember => ({ id, fullName: id, avatarUrl: null, roleNames: [], markingRole: true, canEdit, halls, daysOff: [] });
    const team = [member("operator", null), member("online", ["online"]), member("both", ["online", "vidula"]), member("viewer", null, false)];
    const at = (centreId: string | null) => row(null, String(centreId), {}, { centreId });
    const ids = (...halls: (string | null)[]) => markersFor(team, halls.map(at)).map((m) => m.id);
    expect(ids("online")).toEqual(["operator", "online", "both"]);
    expect(ids("online", "vidula")).toEqual(["operator", "both"]);
    expect(ids("universe")).toEqual(["operator"]);
    expect(ids(null)).toEqual(["operator", "online", "both"]);
  });

  test("shares evenly, the first ones get the extra papers", () => {
    expect(splitCounts(71, 3)).toEqual([24, 24, 23]);
    expect(splitCounts(2, 3)).toEqual([1, 1, 0]);
    expect(splitCounts(5, 0)).toEqual([]);
    expect(splitCounts(10, 2, [3, 4])).toEqual([3, 4]);
  });

  test("sharing both papers leaves out a student with one already given", () => {
    expect(freeStudents(rows, ["m", "e"], null)).toHaveLength(0);
    expect(freeStudents(rows, ["e"], null)).toEqual(["Cara"]);
    expect(freeStudents(rows, ["e"], "online")).toEqual([]);
  });

  test("compares papers received with papers marked", () => {
    const counts = [
      { centreId: "hall", partId: "m", received: 5 },
      { centreId: "hall", partId: "e", received: 0 },
      { centreId: "online", partId: "m", received: 1 },
    ];
    expect(countGap(rows, counts)).toEqual([
      { centreId: "hall", partId: "m", received: 5, marked: 2, gap: 3 },
      { centreId: "hall", partId: "e", received: 0, marked: 0, gap: 0 },
      { centreId: "online", partId: "m", received: 1, marked: 0, gap: 1 },
    ]);
    expect(countGap(rows, [{ centreId: "hall", partId: "m", received: 1 }])[0].gap).toBe(-1);
  });
});
