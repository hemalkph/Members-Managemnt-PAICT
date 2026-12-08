import { describe, expect, it } from "vitest";
import { pickDeadline } from "@/lib/work/deadline-pick";
import type { MonthDeadline } from "@/lib/work/deadlines";

const d = (month: string, passed = false): MonthDeadline =>
  ({ month, deadline: `${month}-28T00:00:00+05:30`, lastDayLabel: "", lastDay: "", passed, daysLeft: passed ? null : 2 }) as MonthDeadline;

const deadlines = new Map([
  ["2026-11", d("2026-11")],
  ["2026-12", d("2026-12")],
  ["2027-01", d("2027-01")],
]);

describe("pickDeadline", () => {
  it("shows last month's deadline while it is still open", () => {
    expect(pickDeadline({ month: "2026-12", now: "2026-12", deadlines, closedMonths: [] })?.month).toBe("2026-11");
  });

  it("moves on once last month is closed for payments", () => {
    expect(pickDeadline({ month: "2026-12", now: "2026-12", deadlines, closedMonths: ["2026-11"] })?.month).toBe("2026-12");
  });

  it("moves on once last month's deadline has passed", () => {
    const passed = new Map(deadlines).set("2026-11", d("2026-11", true));
    expect(pickDeadline({ month: "2026-12", now: "2026-12", deadlines: passed, closedMonths: [] })?.month).toBe("2026-12");
  });

  it("uses a later pay start month as it is", () => {
    expect(pickDeadline({ month: "2027-01", now: "2026-12", deadlines, closedMonths: [] })?.month).toBe("2027-01");
  });
});
