import { describe, expect, test } from "vitest";
import { DEFAULT_GRADES, DEFAULT_PASS, rankRows, scoreRow, summarise } from "@/lib/marks/score";
import { entryOf, partKind, type ExamConfig, type SheetRow } from "@/lib/marks/types";

const config: ExamConfig = {
  examId: "e",
  label: "RFP 07",
  year: 2027,
  parts: [
    { id: "m", name: "MCQ", max: 50, kind: "mcq" },
    { id: "s", name: "SE & Essay", max: 50, kind: "essay" },
  ],
  passPercent: DEFAULT_PASS,
  grades: DEFAULT_GRADES,
  state: "open",
};
type Mark = number | "missing" | null;
let n = 0;
/** null is a paper nobody has marked. */
const row = (mcq: Mark, essay: Mark, centreId: string | null = null): SheetRow => {
  const id = `s${n++}`;
  const base: SheetRow = {
    student: { id, no: null, name: id, district: "", year: 2027, centreId: null, toCheck: false },
    sheetId: id,
    centreId,
    remarks: "",
    addedBy: null,
    entries: {},
  };
  for (const [partId, mark] of [["m", mcq], ["s", essay]] as const)
    if (mark !== null)
      base.entries[partId] = {
        ...entryOf(base, partId),
        status: mark === "missing" ? "missing" : "marked",
        marks: mark === "missing" ? null : mark,
      };
  return base;
};
const score = (mcq: Mark, essay: Mark) => scoreRow(row(mcq, essay), config);

describe("one student", () => {
  test("a paper still waiting gives no grade", () => {
    expect(score(30, null)).toEqual({
      state: "partial", wrote: null, total: 30, max: 100, percent: null, grade: null, pass: null,
    });
    expect(score(null, null)).toMatchObject({ state: "waiting", total: null, grade: null });
    expect(score("missing", null)).toMatchObject({ state: "waiting", grade: null });
  });

  test("one paper is the final mark out of 100, never scaled up", () => {
    expect(score(30, "missing")).toEqual({
      state: "complete", wrote: "mcq", total: 30, max: 100, percent: 30, grade: "F", pass: false,
    });
    expect(score("missing", 42)).toMatchObject({ wrote: "essay", total: 42, grade: "S", pass: true });
  });

  test("a full paper adds both, without rounding errors", () => {
    expect(score(30, 21.75)).toMatchObject({ wrote: "full", total: 51.75, grade: "S", pass: true });
    expect(score(0.1, 0.2).total).toBe(0.3);
    expect(score(0, 0)).toMatchObject({ state: "complete", total: 0, grade: "F" });
  });

  test("a student who wrote nothing is absent", () => {
    expect(score("missing", "missing")).toMatchObject({ state: "absent", wrote: null, total: null, grade: null, pass: null });
  });

  test.each([
    [75, "A"], [74.99, "B"], [65, "B"], [64.99, "C"], [55, "C"], [54.99, "S"], [35, "S"], [34.99, "F"],
  ])("%d gives %s", (total, grade) => {
    const first = Math.min(50, total);
    const s = score(first, Math.round((total - first) * 100) / 100);
    expect([s.total, s.grade, s.pass]).toEqual([total, grade, total >= 35]);
  });

  test("grades follow the percentage when the full marks are not 100", () => {
    const c = { ...config, parts: [config.parts[0], { ...config.parts[1], max: 100 }] };
    expect(scoreRow(row(50, 62.5), c)).toMatchObject({ max: 150, percent: 75, grade: "A" });
  });
});

describe("ranks", () => {
  test("one list for everyone, ties share a rank and the next one is skipped", () => {
    const rows = [row(40, 40, "a"), row(40, "missing", "a"), row(20, 20, "b"), row(10, 5, "a"), row(50, null), row("missing", "missing")];
    const { overall, byCentre } = rankRows(rows, config);
    const of = (m: Map<string, number>) => rows.map((r) => m.get(r.student.id) ?? null);
    expect(of(overall)).toEqual([1, 2, 2, 4, null, null]);
    expect(of(byCentre)).toEqual([1, 2, 1, 3, null, null]);
  });
});

describe("the whole exam", () => {
  test("counts, averages and grades use complete students only", () => {
    const s = summarise([row(40, 40), row(30, "missing"), row(20, 20), row(50, null), row(null, null), row("missing", "missing")], config);
    expect(s).toMatchObject({
      students: 6, complete: 3, partial: 1, waiting: 1, absent: 1, pass: 2, fail: 1,
      highest: 80, lowest: 30, average: 50, median: 40, grades: { A: 1, B: 0, C: 0, S: 1, F: 1 },
    });
    expect(s.passRate).toBeCloseTo(66.67, 2);
    expect(summarise([row(10, 10), row(20, 20)], config).median).toBe(30);
  });

  test("nothing finished gives empty figures, not zeros", () => {
    expect(summarise([row(50, null)], config)).toMatchObject({
      complete: 0, passRate: null, highest: null, lowest: null, average: null, median: null,
    });
  });
});

test("parts are recognised by name", () => {
  expect(["MCQ", "SE & Essay", "Essay", "Paper I", "MCQ + Essay"].map(partKind)).toEqual([
    "mcq", "essay", "essay", "other", "other",
  ]);
});
