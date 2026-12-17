import { describe, expect, it } from "vitest";
import { waitsForLabel } from "@/lib/tasks/dependencies";
import { nextOccurrences, occurrenceDays, ruleLabel, type RecurrenceRule } from "@/lib/tasks/recurrence";
import { recurringProblems, sortIssues, toMyIssue, type IssueView } from "@/lib/work/issues";

const monthly = (monthDay: number, startsOn = "2027-01-01"): RecurrenceRule => ({
  frequency: "monthly",
  weekdays: [],
  monthDay,
  startsOn,
  endsOn: null,
});

// The same cases as tests/db/recurring-tasks.test.ts, so the dialog's preview and the made tasks agree.
describe("repeat dates", () => {
  it("puts a monthly 31st on the last day of shorter months", () => {
    expect(occurrenceDays(monthly(31), "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("puts a monthly 29th on February 29 only in a leap year", () => {
    expect(occurrenceDays(monthly(29), "2027-02-01", "2027-02-28")).toEqual(["2027-02-28"]);
    expect(occurrenceDays(monthly(29), "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });

  it("keeps weekly days inside the start and end", () => {
    const rule: RecurrenceRule = { frequency: "weekly", weekdays: [1, 4], monthDay: null, startsOn: "2027-03-02", endsOn: "2027-03-11" };
    expect(occurrenceDays(rule, "2027-03-01", "2027-03-31")).toEqual(["2027-03-04", "2027-03-08", "2027-03-11"]);
  });

  it("previews the next three dates, and none for an empty rule", () => {
    const rule: RecurrenceRule = { frequency: "weekly", weekdays: [7], monthDay: null, startsOn: "2026-12-18", endsOn: null };
    expect(nextOccurrences(rule, "2026-12-18")).toEqual(["2026-12-20", "2026-12-27", "2027-01-03"]);
    expect(nextOccurrences({ ...rule, weekdays: [] }, "2026-12-18")).toEqual([]);
  });

  it("names the rule in plain words", () => {
    expect(ruleLabel({ frequency: "weekly", weekdays: [4, 1], monthDay: null })).toBe("Every Mon and Thu");
    expect(ruleLabel({ frequency: "weekly", weekdays: [1, 2, 3, 4, 5], monthDay: null })).toBe("Every weekday");
    expect(ruleLabel({ frequency: "monthly", weekdays: [], monthDay: 22 })).toBe("Monthly on the 22nd");
  });
});

describe("waits for", () => {
  it("names at most two tasks and never a hidden one", () => {
    expect(
      waitsForLabel([
        { id: "a", title: "Type set", done: false },
        { id: "b", title: null, done: false },
        { id: "c", title: "Proof", done: true },
      ]),
    ).toBe("Waits for Type set and 1 other task");
    expect(waitsForLabel([{ id: "a", title: "Type set", done: true }])).toBeNull();
  });
});

describe("issues", () => {
  it("ranks recurring kinds of problem", () => {
    const rows = [
      { kind: "correction", category: "accuracy" },
      { kind: "blocker", category: "missing_info" },
      { kind: "correction", category: "accuracy" },
    ] as const;
    expect(recurringProblems([...rows])).toEqual([
      { category: "accuracy", blockers: 0, corrections: 2, total: 2 },
      { category: "missing_info", blockers: 1, corrections: 0, total: 1 },
    ]);
  });

  it("lists open issues before resolved ones", () => {
    const base = { kind: "blocker", category: "tools", note: null, version: 1, reopened: 0 } as const;
    const list: IssueView[] = [
      { ...base, id: "old-open", state: "open", createdAt: "2026-12-01T00:00:00Z" },
      { ...base, id: "new-done", state: "resolved", createdAt: "2026-12-10T00:00:00Z" },
    ];
    expect(sortIssues(list).map((i) => i.id)).toEqual(["old-open", "new-done"]);
  });

  it("links an issue to the work it is on", () => {
    const row = { id: "i", kind: "blocker", category: "tools", state: "open", raised_by: "me", task: null, submission: null } as const;
    expect(toMyIssue("me", { ...row, stage: { paper: { id: "p1", title: "Paper 1" } } }).href).toBe("/papers/p1");
    expect(toMyIssue("me", { ...row, stage: null, task: { title: "Print" } }).href).toBe("/tasks");
    expect(toMyIssue("admin", { ...row, stage: null, task: { title: "Print" } }).href).toBe("/admin/tasks");
  });
});
