import { expect, test } from "vitest";
import { toPoints, trend, type ProgressRow } from "@/lib/marks/progress";
import { DEFAULT_GRADES } from "@/lib/marks/score";

const row = (name: string, over: Partial<ProgressRow> = {}): ProgressRow => ({
  exam_id: name,
  name,
  exam_date: "2026-12-14",
  grades: DEFAULT_GRADES,
  max_marks: 100,
  on_exam: true,
  marked: 2,
  waiting: 0,
  total: 60,
  place: 4,
  students: 70,
  average: 45.5,
  ...over,
});
const none = { total: null, place: null };

test("a point has the mark, grade, place and the average of everyone in percent", () => {
  expect(toPoints([row("RFP 01", { max_marks: 80, total: 60, average: 40 })])).toEqual([
    {
      examId: "RFP 01",
      label: "RFP 01",
      date: "2026-12-14",
      state: "complete",
      total: 60,
      percent: 75,
      grade: "A",
      rank: 4,
      of: 70,
      average: 50,
    },
  ]);
});

test("not on the exam, waiting, one paper marked and absent are told apart and have no percent", () => {
  const points = toPoints([
    row("a", { ...none, on_exam: false, marked: 0 }),
    row("b", { ...none, marked: 0, waiting: 2 }),
    row("c", { ...none, marked: 1, waiting: 1 }),
    row("d", { ...none, marked: 0 }),
    row("e", { ...none, marked: 0, average: null, students: 0 }),
  ]);
  expect(points.map((p) => p.state)).toEqual(["off", "waiting", "partial", "absent", "absent"]);
  expect(points.every((p) => p.percent === null && p.grade === null)).toBe(true);
  expect(points[4].average).toBeNull();
});

test("the change is between the last two final marks, over any gap, and a zero counts", () => {
  expect(trend(toPoints([row("a", { total: 40 }), row("b", none), row("c", { total: 55.5 }), row("d", none)]))).toEqual(
    { change: 15.5, best: 55.5 },
  );
  expect(trend(toPoints([row("a", { total: 40 }), row("b", { total: 0 })]))).toEqual({ change: -40, best: 40 });
  expect(trend(toPoints([row("a", { total: 40 })]))).toEqual({ change: null, best: 40 });
  expect(trend([])).toEqual({ change: null, best: null });
});
