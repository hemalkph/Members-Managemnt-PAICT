import { describe, expect, test } from "vitest";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import {
  bestRanked,
  byDistrict,
  byLiveClasses,
  byShy,
  byStream,
  DISTRICT_BANDS,
  ictAgainstOthers,
  insightFindings,
  insightStudents,
  ISLAND_BANDS,
  passedAll,
  passLevel,
  rankBands,
  resultPatterns,
  shareBelow,
  streamOf,
  subjectGrades,
  zHistogram,
  zSummary,
} from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

let next = 0;
const found = (o: Partial<AlStudent> = {}) => makeStudent({ id: `s${++next}`, checkStatus: "found", stream: "Commerce", ...o });
const grades = (...g: string[]) =>
  g.map((grade, i) => ({ name: i === 0 ? "INFORMATION & COMMUNICATION TECHNOLOGY" : `SUBJECT ${i}`, grade }));
const zs = (...z: (number | null)[]) => z.map((zScore) => found({ zScore }));

describe("who is counted", () => {
  test("only students with a result, narrowed by every filter at once", () => {
    const list = [
      found({ district: "Galle", shyBucket: "1st" }),
      found({ district: " Galle ", shyBucket: "2nd" }),
      found({ district: "Kandy", shyBucket: "2nd" }),
      found({ district: "Galle", shyBucket: "2nd", stream: "Arts" }),
      makeStudent({ district: "Galle", shyBucket: "2nd", stream: "Commerce" }),
    ];
    const everyone = { stream: "", shy: "", district: "" };
    expect(insightStudents(list, everyone)).toHaveLength(4);
    expect(insightStudents(list, { stream: "Commerce", shy: "2nd", district: "Galle" })).toEqual([list[1]]);
  });

  test("a stream keeps its own name, and rare or blank ones fall together", () => {
    expect(streamOf(found({ stream: " Non " }))).toBe("Non");
    expect(streamOf(found({ stream: "Physical Science" }))).toBe("Other");
    expect(streamOf(found({ stream: "" }))).toBe("Other");
  });
});

describe("Z-score", () => {
  test("middle and quarter points for odd, even, one and no students", () => {
    expect(zSummary(zs(2, 0, 1))).toMatchObject({ n: 3, mid: 1, p25: 0.5, p75: 1.5 });
    expect(zSummary(zs(0, 1, 2, 3))).toMatchObject({ n: 4, mid: 1.5 });
    expect(zSummary(zs(-0.4))).toMatchObject({ n: 1, p10: -0.4, mid: -0.4, p90: -0.4 });
    expect(zSummary(zs(null))).toBeNull();
    expect(zSummary([])).toBeNull();
  });

  test("a score on an edge goes in the upper step, negatives included, and empty steps stay", () => {
    const bins = zHistogram(zs(-0.25, -0.01, 0, 0.2499, 0.75, null));
    expect(bins.map((b) => [b.from, b.total])).toEqual([
      [-0.25, 2],
      [0, 2],
      [0.25, 0],
      [0.5, 0],
      [0.75, 1],
    ]);
    expect(zHistogram(zs(null))).toEqual([]);
  });

  test("the finder counts students strictly below", () => {
    const list = zs(0, 1, 1, 2, null);
    expect(shareBelow(list, 1)).toEqual({ below: 1, n: 4, pct: 25 });
    expect(shareBelow(list, 9)).toEqual({ below: 4, n: 4, pct: 100 });
    // One student is still above, so it must not say 100%.
    expect(shareBelow(zs(...Array(299).fill(0), 2), 1)?.pct).toBe(99);
    expect(shareBelow([], 1)).toBeNull();
  });
});

describe("ranks", () => {
  test("a rank on an edge stays in the lower band, and no rank is not counted", () => {
    const list = [1, 100, 101, 500, 25000, 25001, null].map((islandRank) => found({ islandRank }));
    const rows = rankBands(list, "islandRank");
    expect(rows.map((r) => r.label)).toEqual(ISLAND_BANDS.map((b) => b.label));
    expect(rows.map((r) => r.students.length)).toEqual([2, 2, 0, 0, 0, 1, 1]);
    const district = rankBands([found({ districtRank: 10 }), found({ districtRank: 11 })], "districtRank");
    expect(district).toHaveLength(DISTRICT_BANDS.length);
    expect(district.slice(0, 2).map((r) => r.students.length)).toEqual([1, 1]);
  });

  test("best ranks come first and unranked students are left out", () => {
    const list = [found({ islandRank: 40 }), found({ islandRank: null }), found({ islandRank: 7 })];
    expect(bestRanked(list, "islandRank", 10).map((s) => s.islandRank)).toEqual([7, 40]);
  });
});

describe("overall result", () => {
  test("passes count A to S, and absent for all three is not a fail", () => {
    expect(passLevel(found({ subjects: grades("A", "S", "C") }))).toBe("3");
    expect(passLevel(found({ subjects: grades("S", "S", "F") }))).toBe("2");
    expect(passLevel(found({ subjects: grades("S", "AB", "AB") }))).toBe("1");
    expect(passLevel(found({ subjects: grades("F", "AB", "F") }))).toBe("0");
    expect(passLevel(found({ subjects: grades("AB", "AB", "AB") }))).toBe("absent");
    expect(passLevel(found({ subjects: grades("ab", " ab ", "Ab") }))).toBe("absent");
    expect(passLevel(found({ subjects: [] }))).toBeNull();
  });

  test("two passes with only two subjects saved is not all three", () => {
    expect(passLevel(found({ subjects: grades("A", "A") }))).toBeNull();
  });

  test("the pass share leaves absent and unknown students out", () => {
    const list = [grades("A", "A", "A"), grades("S", "S", "F"), grades("AB", "AB", "AB"), []].map((subjects) => found({ subjects }));
    expect(passedAll(list)).toEqual({ passed: 1, n: 2, pct: 50 });
    expect(passedAll([])).toEqual({ passed: 0, n: 0, pct: 0 });
  });

  test("patterns ignore the order subjects were saved in", () => {
    const list = [grades("S", "C", "S"), grades("C", "S", "S"), grades("A", "A", "A")].map((subjects) => found({ subjects }));
    expect(resultPatterns(list).map((p) => [p.label, p.students.length])).toEqual([
      ["1C 2S", 2],
      ["3A", 1],
    ]);
  });
});

describe("subjects", () => {
  test("one row a subject whatever the capitals, biggest first", () => {
    const list = [
      found({ subjects: [{ name: "Information & Communication Technology", grade: "a" }, { name: "SCIENCE FOR TECHNOLOGY", grade: "F" }] }),
      found({ subjects: [{ name: "INFORMATION &  COMMUNICATION TECHNOLOGY", grade: "AB" }, { name: "Physics", grade: "" }] }),
    ];
    const rows = subjectGrades(list);
    expect(rows.map((r) => [r.label, r.total])).toEqual([
      ["ICT", 2],
      ["Science for Technology", 1],
    ]);
    expect(rows[0].byGrade.A).toHaveLength(1);
    expect(rows[0].byGrade.AB).toHaveLength(1);
  });

  test("ICT totals match the Analytics tab", () => {
    const list = ["A", "B", "C", "S", "F", "AB", "S"].map((g) => found({ ictGrade: g, subjects: grades(g, "C", "C") }));
    const a = computeAlAnalytics(list, []);
    const ict = subjectGrades(list)[0];
    expect(a.ictGrades.map((g) => g.count)).toEqual((["A", "B", "C", "S", "F", "AB"] as const).map((g) => ict.byGrade[g].length));
    expect(insightStudents(list, { stream: "", shy: "", district: "" })).toHaveLength(a.collectedCount);
  });

  test("ICT is best or weakest only when it beats or trails both others", () => {
    const one = (...g: string[]) => found({ ictGrade: g[0], subjects: grades(...g) });
    const r = ictAgainstOthers([one("A", "B", "C"), one("F", "S", "C"), one("B", "B", "S"), one("C", "A", "S"), one("AB", "A", "A"), one("A", "A")]);
    expect([r.best.length, r.level.length, r.weakest.length]).toEqual([1, 2, 1]);
  });
});

describe("groups", () => {
  test("every student lands in exactly one group", () => {
    const list = [
      found({ stream: "Arts", shyBucket: "2nd", liveSessions: 0, district: "Moneragala" }),
      found({ stream: "Zoo", shyBucket: "older", liveSessions: 4, district: "" }),
      found({ stream: "Commerce", shyBucket: "unknown", liveSessions: 9, district: "moneragala " }),
    ];
    for (const groups of [byStream(list), byShy(list), byLiveClasses(list), byDistrict(list)]) {
      expect(groups.flatMap((g) => g.students)).toHaveLength(3);
    }
    expect(byLiveClasses(list).map((g) => g.label)).toEqual(["None", "4 or more"]);
    expect(byDistrict(list).map((g) => [g.label, g.students.length])).toEqual([["Moneragala", 2], ["Not given", 1]]);
  });
});

describe("findings", () => {
  test("small groups are never called the best", () => {
    const list = [
      ...Array.from({ length: 30 }, () => found({ stream: "Commerce", district: "Galle", zScore: 0.5, subjects: grades("S", "S", "F") })),
      ...Array.from({ length: 30 }, () => found({ stream: "Arts", district: "Kandy", zScore: 0.2, subjects: grades("S", "S", "S") })),
      ...Array.from({ length: 3 }, () => found({ stream: "Non", district: "Matara", zScore: 2.5, subjects: grades("A", "A", "A") })),
    ];
    const text = insightFindings(list).map((f) => f.text).join("\n");
    expect(text).toContain("Arts");
    expect(text).toContain("Galle");
    expect(text).not.toContain("Matara");
    expect(insightFindings([])).toEqual([]);
  });
});
