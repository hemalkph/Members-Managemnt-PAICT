import { describe, expect, test } from "vitest";
import { buildSuggestions, type TaskSource } from "@/lib/work/suggestion-rules";

const day = (iso: string) => iso.slice(0, 10);
const base = { papers: [], tasks: [], marking: [], video: null, dismissed: new Map<string, string>(), formatDay: day };
const task = (over: Partial<TaskSource> = {}): TaskSource => ({
  id: "t1",
  title: "Exam posters",
  completedAt: "2027-01-05T10:00:00Z",
  quantity: 3,
  paperStage: false,
  logged: false,
  roleName: "Designer",
  rates: [{ id: "r1", name: "Poster", unit: "poster", price: 1500 }],
  ...over,
});

describe("ready to log", () => {
  test("a finished task with one rate is confirmed in place, with its quantity filled in", () => {
    const [s] = buildSuggestions({ ...base, tasks: [task()] });
    expect(s).toMatchObject({ ref: "task:t1", confirm: "inline", quantity: 3, unit: "poster", rate: { price: 1500 } });
  });

  test("a design with no rate, or several, goes to the full form and no rate is guessed", () => {
    for (const rates of [[], [task().rates[0], { id: "r2", name: "Banner", unit: "banner", price: 900 }]]) {
      const [s] = buildSuggestions({ ...base, tasks: [task({ rates })] });
      expect(s).toMatchObject({ confirm: "form", rate: null, href: "/work/new?task=t1" });
    }
  });

  test("a paper stage listed as a task is never a plain task suggestion", () => {
    expect(buildSuggestions({ ...base, tasks: [task({ paperStage: true })] })).toEqual([]);
  });

  test("logged tasks and tasks without a quantity are left out", () => {
    expect(buildSuggestions({ ...base, tasks: [task({ logged: true }), task({ id: "t2", quantity: null })] })).toEqual(
      [],
    );
  });

  test("a partly logged marking set shows only what is left, and nothing when all is logged", () => {
    const marking = [
      { examId: "e1", examName: "RFP 04", left: 12, noHall: 2 },
      { examId: "e2", examName: "RFP 05", left: 0, noHall: 0 },
    ];
    const out = buildSuggestions({ ...base, marking });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ ref: "marking:e1", quantity: 12, confirm: "form", href: "/work/marking?exam=e1" });
    expect(out[0].evidence).toContain("2 without a centre");
  });

  test("claimed videos are not counted, and videos are always picked by hand", () => {
    expect(buildSuggestions({ ...base, video: { monthId: "m1", monthName: "2027 January", waiting: 0 } })).toEqual([]);
    const [s] = buildSuggestions({ ...base, video: { monthId: "m1", monthName: "2027 January", waiting: 3 } });
    expect(s).toMatchObject({ kind: "video", confirm: "form", href: "/work/new" });
  });

  test("a dismissed suggestion stays hidden until its work changes", () => {
    const dismissed = new Map([["task:t1", "2027-01-05T10:00:00Z|3"]]);
    expect(buildSuggestions({ ...base, tasks: [task()], dismissed })).toEqual([]);
    expect(buildSuggestions({ ...base, tasks: [task({ quantity: 5 })], dismissed })).toHaveLength(1);
  });
});
