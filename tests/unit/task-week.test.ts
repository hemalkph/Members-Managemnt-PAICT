import { describe, expect, it } from "vitest";
import { streak, weekStrip } from "@/lib/tasks/week";

// 2026-12-09 is a Wednesday. Times are UTC; Colombo is UTC+5:30.
const at = (iso: string) => ({ completedAt: iso });

describe("weekStrip", () => {
  it("runs Monday to Sunday around today", () => {
    const week = weekStrip("2026-12-09", [], []);
    expect(week.map((d) => d.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(week.map((d) => d.today)).toEqual([false, false, true, false, false, false, false]);
    expect(week.filter((d) => d.past).map((d) => d.label)).toEqual(["Mon", "Tue"]);
  });

  it("counts finished tasks on their Sri Lanka day and open tasks on their due day", () => {
    const week = weekStrip(
      "2026-12-09",
      [at("2026-12-07T10:00:00Z"), at("2026-12-07T19:00:00Z"), at("2026-12-01T10:00:00Z")],
      [{ dueDate: "2026-12-11" }, { dueDate: "2026-12-11" }, { dueDate: null }],
    );
    // 19:00 UTC on the 7th is 00:30 on the 8th in Colombo.
    expect(week[0].done).toBe(1);
    expect(week[1].done).toBe(1);
    expect(week[4].due).toBe(2);
  });

  it("starts on the Monday before when today is Sunday", () => {
    expect(weekStrip("2026-12-13", [], [])[0].date).toBe("2026-12-07");
  });
});

describe("streak", () => {
  it("counts days in a row ending today", () => {
    expect(streak("2026-12-09", [at("2026-12-09T05:00:00Z"), at("2026-12-08T05:00:00Z"), at("2026-12-07T05:00:00Z")])).toBe(3);
  });

  it("keeps yesterday's run when nothing is done today yet", () => {
    expect(streak("2026-12-09", [at("2026-12-08T05:00:00Z"), at("2026-12-07T05:00:00Z")])).toBe(2);
  });

  it("stops at a missed day", () => {
    expect(streak("2026-12-09", [at("2026-12-09T05:00:00Z"), at("2026-12-07T05:00:00Z")])).toBe(1);
    expect(streak("2026-12-09", [])).toBe(0);
  });
});
