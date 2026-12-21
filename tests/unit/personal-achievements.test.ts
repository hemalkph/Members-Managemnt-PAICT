import { describe, expect, test } from "vitest";
import { personalMilestones, type MilestoneHistory } from "@/lib/work/achievements";

const base: MilestoneHistory = { today: "2027-01-20", approved: [], tasks: [], leave: [] };
const task = (
  id: string,
  due: string,
  done: string | null,
  status: "open" | "done" | "cancelled" = done ? "done" : "open",
) => ({
  id,
  title: `Task ${id}`,
  status,
  dueDay: due,
  doneDay: done,
});
const work = (id: string, day: string, corrected = false) => ({
  id,
  title: `Work ${id}`,
  approvedAt: `${day}T10:00:00Z`,
  corrected,
  month: day.slice(0, 7),
});
const get = (h: MilestoneHistory, key: string) => personalMilestones(h).find((m) => m.key === key)!;

describe("personal milestones", () => {
  test("with no history, the task and approval milestones are pending", () => {
    expect(get(base, "on_time").state).toBe("pending");
    expect(get(base, "clean_approvals").state).toBe("pending");
    expect(get(base, "first_approved").state).toBe("in_progress");
  });

  test("the first approved work is reached on its day and links to its pay month", () => {
    const m = get({ ...base, approved: [work("b", "2027-01-09"), work("a", "2027-01-05")] }, "first_approved");
    expect(m.state).toBe("reached");
    expect(m.reachedAt).toBe("2027-01-05T10:00:00Z");
    expect(m.evidence).toEqual([{ id: "a", label: "Work a", at: "2027-01-05T10:00:00Z", href: "/work?month=2027-01" }]);
  });

  test("a task listed twice counts once", () => {
    const t = task("1", "2027-01-05", "2027-01-04");
    const m = get({ ...base, tasks: [t, t, t, t, t] }, "on_time");
    expect(m.progress).toBe(1);
    expect(m.state).toBe("in_progress");
  });

  test("cancelled tasks and tasks due on approved leave don't count either way", () => {
    const h: MilestoneHistory = {
      ...base,
      tasks: [
        task("1", "2027-01-02", "2027-01-02"),
        task("2", "2027-01-03", "2027-01-03"),
        task("3", "2027-01-04", "2027-01-04"),
        task("4", "2027-01-05", "2027-01-05"),
        task("5", "2027-01-06", "2027-01-06", "cancelled"),
        task("6", "2027-01-10", "2027-01-10"),
        task("7", "2027-01-12", null),
      ],
      leave: [{ from: "2027-01-10", to: "2027-01-12" }],
    };
    const m = get(h, "on_time");
    expect(m.progress).toBe(4);
    expect(m.evidence.map((e) => e.id)).toEqual(["4", "3", "2", "1"]);
  });

  test("five on time are reached on the fifth, and a late one never counts", () => {
    const days = ["01", "02", "03", "04", "05", "06"].map((d) => `2027-01-${d}`);
    const tasks = days.map((d, i) => task(String(i), d, i === 2 ? "2027-01-09" : d));
    const m = get({ ...base, tasks }, "on_time");
    expect(m.state).toBe("reached");
    expect(m.reachedAt).toBe("2027-01-06");
    expect(m.evidence.map((e) => e.id)).not.toContain("2");
  });

  test("approvals that were sent back or changed don't count as first time", () => {
    const approved = [1, 2, 3, 4, 5, 6].map((n) => work(String(n), `2027-01-0${n}`, n % 2 === 0));
    const m = get({ ...base, approved }, "clean_approvals");
    expect(m.progress).toBe(3);
    expect(m.state).toBe("in_progress");
  });
});
