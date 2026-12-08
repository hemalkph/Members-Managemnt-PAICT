import { describe, expect, it } from "vitest";
import { periodRuler, periodTicks } from "@/lib/core/period";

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

describe("periodTicks", () => {
  it("lists every day of the pay month and marks where the new month starts", () => {
    const t = periodTicks("2026-11");
    expect(t).toHaveLength(30);
    expect(t[0]).toEqual({ label: "11 Nov", newMonth: null });
    expect(t[20]).toEqual({ label: "1 Dec", newMonth: "Dec" });
    expect(t[29]).toEqual({ label: "10 Dec", newMonth: null });
  });
});
