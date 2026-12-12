import { describe, expect, test } from "vitest";
import { byHall, findings, finals, mcqVsEssay, ofWrote, searchFinals, sortFinals, spread } from "@/lib/marks/results";
import { DEFAULT_GRADES, DEFAULT_PASS } from "@/lib/marks/score";
import { entryOf, type ExamConfig, type SheetRow } from "@/lib/marks/types";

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
const halls = [
  { id: "h1", name: "Hall One", active: true },
  { id: "h2", name: "Hall Two", active: true },
];
type Mark = number | "missing" | null;
/** null is a paper nobody has marked. */
const row = (id: string, mcq: Mark, essay: Mark, centreId: string | null = null): SheetRow => {
  const base: SheetRow = {
    student: {
      id,
      no: `99${id.padStart(4, "0")}`,
      name: `Student ${id}`,
      district: "",
      year: 2027,
      centreId: null,
      toCheck: false,
    },
    sheetId: id,
    centreId,
    remarks: "",
    addedBy: null,
    entries: {},
  };
  for (const [partId, mark] of [
    ["m", mcq],
    ["s", essay],
  ] as const)
    if (mark !== null)
      base.entries[partId] = {
        ...entryOf(base, partId),
        status: mark === "missing" ? "missing" : "marked",
        marks: mark === "missing" ? null : mark,
      };
  return base;
};
const many = (n: number, mcq: Mark, essay: Mark, centreId: string | null = null, from = 0) =>
  Array.from({ length: n }, (_, i) => row(String(from + i), mcq, essay, centreId));
const of = (rows: SheetRow[]) => finals(rows, config);

describe("the students with a final mark", () => {
  const rows = [
    row("1", 20, 20),
    row("2", 40, 40),
    row("3", 30, "missing"),
    row("4", 30, null),
    row("5", "missing", "missing"),
  ];

  test("leaves out students with a paper waiting or nothing written", () => {
    expect(of(rows).map((r) => [r.row.student.id, r.rank])).toEqual([
      ["2", 1],
      ["1", 2],
      ["3", 3],
    ]);
  });
  test("choosing who wrote what never changes a rank", () => {
    expect(ofWrote(of(rows), "one").map((r) => [r.row.student.id, r.rank])).toEqual([["3", 3]]);
    expect(ofWrote(of(rows), "full").map((r) => r.rank)).toEqual([1, 2]);
    expect(ofWrote(of(rows), "all")).toHaveLength(3);
  });
  test("sorts by a paper with the ones who did not write it last, both ways", () => {
    const ids = (desc: boolean) => sortFinals(of(rows), { key: "s", desc }, config).map((r) => r.row.student.id);
    expect(ids(true)).toEqual(["2", "1", "3"]);
    expect(ids(false)).toEqual(["1", "2", "3"]);
  });
  test("equal marks stay in rank order, then by Student ID", () => {
    const same = of([row("3", 20, 20), row("1", 20, 20), row("2", 20, 20)]);
    expect(sortFinals(same, { key: "rank", desc: false }, config).map((r) => r.row.student.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(sortFinals(same, { key: "m", desc: true }, config).map((r) => r.row.student.id)).toEqual(["1", "2", "3"]);
  });
  test("is found by ID or name", () => {
    expect(searchFinals(of(rows), "990002").map((r) => r.row.student.id)).toEqual(["2"]);
    rows[2].student.name = "Anna Example";
    expect(searchFinals(of(rows), "exam").map((r) => r.row.student.id)).toEqual(["3"]);
    expect(searchFinals(of(rows), "  ")).toHaveLength(3);
  });
});

describe("how the marks spread", () => {
  const bins = spread(
    of([row("1", 50, 50), row("2", 47.5, 47.5), row("3", 20, 14.75), row("4", 20, 15), row("5", 0, 0)]),
    config,
  );

  test("has 20 steps of 5, and 100 is in the last one", () => {
    expect(bins).toHaveLength(20);
    expect(bins.at(-1)).toMatchObject({ from: 95, to: 100, grade: "A", ids: ["1", "2"] });
    expect(bins[0].ids).toEqual(["5"]);
  });
  test("34.75 and the pass mark are in different steps", () => {
    expect(bins[6]).toMatchObject({ from: 30, grade: "F", ids: ["3"] });
    expect(bins[7]).toMatchObject({ from: 35, grade: "S", ids: ["4"] });
  });
  test("a step with two grades in it takes the lower one", () => {
    const odd = {
      ...config,
      grades: [
        { grade: "A", min: 72 },
        { grade: "F", min: 0 },
      ],
    };
    expect(spread([], odd)[14]).toMatchObject({ from: 70, grade: "F" });
  });
});

describe("the halls", () => {
  test("one with nobody finished has no average, rather than 0", () => {
    const list = byHall(
      [row("1", 30, null, "h1"), row("2", 20, 10, "h2"), row("3", 40, 40, "h2"), row("4", 10, 10)],
      config,
      halls,
    );
    expect(list).toEqual([
      { id: "h2", name: "Hall Two", students: 2, ids: ["3", "2"], average: 55, passRate: 50 },
      { id: null, name: "No hall", students: 1, ids: ["4"], average: 20, passRate: 0 },
      { id: "h1", name: "Hall One", students: 1, ids: [], average: null, passRate: null },
    ]);
  });
});

test("the two papers are compared only for students who wrote both", () => {
  expect(mcqVsEssay(of([row("1", 25, 40), row("2", 25, "missing")]), config)).toEqual([
    { id: "1", name: "Student 1", mcq: 50, essay: 80, grade: "B" },
  ]);
  expect(mcqVsEssay(of([row("1", 25, 40)]), { ...config, parts: [config.parts[0]] })).toEqual([]);
});

describe("findings", () => {
  const find = (rows: SheetRow[]) => findings(of(rows), config, halls);

  test("need ten students with a final mark", () => {
    expect(find(many(9, 40, 20))).toEqual([]);
    expect(find(many(10, 40, 20))).toHaveLength(1);
  });
  test("say which paper is behind, and for how many students", () => {
    expect(find(many(10, 40, 34))[0]).toMatchObject({
      text: "Essay is 12 points below MCQ",
      base: "10 students who wrote both",
    });
    expect(find(many(10, 30, 40))[0].text).toBe("MCQ is 20 points below Essay");
  });
  test("do not name a difference that rounds to nothing", () => {
    expect(find(many(10, 40, 40))).toEqual([]);
  });
  test("compare halls only with five students each", () => {
    const small = [...many(8, 40, 40, "h1"), ...many(4, 20, 20, "h2", 50)];
    expect(find(small).some((f) => f.text.includes("Hall"))).toBe(false);
    const big = [...many(8, 40, 40, "h1"), ...many(5, 20, 20, "h2", 50)];
    expect(find(big)[0]).toMatchObject({
      text: "Hall One averages 40 points above Hall Two",
      base: "8 and 5 students",
    });
  });
  test("name the students just under the pass mark, with at most three findings", () => {
    const rows = [...many(8, 40, 30, "h1"), ...many(6, 20, 12, "h2", 50)];
    const list = find(rows);
    expect(list).toHaveLength(3);
    expect(list[2]).toEqual({
      text: "6 students are within 5 points of passing",
      base: "6 did not pass",
      ids: ["50", "51", "52", "53", "54", "55"],
    });
  });
  test("one student is written in the singular", () => {
    expect(find([...many(10, 40, 40), row("90", 16, 16)]).at(-1)).toMatchObject({
      text: "1 student is within 5 points of passing",
      base: "1 did not pass",
    });
  });
});
