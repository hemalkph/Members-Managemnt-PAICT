import { describe, expect, it } from "vitest";
import { periodRuler } from "@/lib/core/period";

describe("periodRuler", () => {
  it("marks how far through a running pay month today is", () => {
    expect(periodRuler("2026-11", "2026-12-08")).toEqual({
      firstLabel: "11 Nov",
      lastLabel: "10 Dec",
      day: 28,
      days: 30,
      pct: 93,
      state: "running",
    });
  });

  it("knows a pay month that has not started yet", () => {
    const r = periodRuler("2026-12", "2026-12-08");
    expect(r.state).toBe("before");
    expect(r.day).toBe(0);
    expect(r.pct).toBe(0);
  });

  it("knows a pay month that has ended", () => {
    const r = periodRuler("2026-10", "2026-12-08");
    expect(r).toMatchObject({ state: "ended", day: 31, days: 31, pct: 100, firstLabel: "11 Oct", lastLabel: "10 Nov" });
  });
});
