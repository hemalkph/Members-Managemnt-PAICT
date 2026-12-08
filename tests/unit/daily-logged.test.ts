import { describe, expect, it } from "vitest";
import { loggedByDay } from "@/lib/work/daily";

describe("loggedByDay", () => {
  it("counts each Colombo day of the pay period up to today, with a running total", () => {
    const rows = [
      { created_at: "2026-11-11T08:00:00+05:30" },
      { created_at: "2026-11-12T23:30:00+05:30" },
      { created_at: "2026-11-12T19:00:00Z" }, // 13 Nov 00:30 in Colombo
    ];
    expect(loggedByDay(rows, "2026-11", "2026-11-13")).toEqual([
      { date: "2026-11-11", count: 1, total: 1 },
      { date: "2026-11-12", count: 1, total: 2 },
      { date: "2026-11-13", count: 1, total: 3 },
    ]);
  });

  it("fills empty days with zero and stops at the period's last day", () => {
    const days = loggedByDay([], "2026-11", "2027-01-01");
    expect(days).toHaveLength(30);
    expect(days[0]).toEqual({ date: "2026-11-11", count: 0, total: 0 });
    expect(days.at(-1)?.date).toBe("2026-12-10");
  });

  it("is empty before the period starts", () => {
    expect(loggedByDay([], "2026-12", "2026-12-08")).toEqual([]);
  });
});
