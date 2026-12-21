import { describe, expect, it } from "vitest";
import { allZero, mirrorRows, niceAxis, rankRows } from "@/components/charts/data";
import type { MoneyMonth } from "@/lib/money/queries";

const month = (over: Partial<MoneyMonth>): MoneyMonth => ({
  key: "2026-11",
  label: "Nov 2026",
  classes: [],
  income: 0,
  staff: 0,
  staffClosed: true,
  printing: 0,
  postage: 0,
  expenses: 0,
  profit: 0,
  missingFees: 0,
  ...over,
});

describe("chart data", () => {
  it("knows when there is nothing to draw", () => {
    expect(allZero([0, 0])).toBe(true);
    expect(allZero([])).toBe(true);
    expect(allZero([0, 3])).toBe(false);
  });

  it("ranks rows biggest first, ties by name, and splits off the rest", () => {
    const rows = [
      { label: "c", value: 3 },
      { label: "b", value: 9 },
      { label: "a", value: 9 },
      { label: "d", value: 1 },
    ];
    const { shown, rest } = rankRows(rows, 2);
    expect(shown.map((r) => r.label)).toEqual(["a", "b"]);
    expect(rest.map((r) => r.label)).toEqual(["c", "d"]);
  });

  it("hangs costs below the line and marks estimated staff pay", () => {
    expect(mirrorRows([month({ income: 282000, staff: 140190, staffClosed: false, profit: 141810 })])).toEqual([
      { key: "2026-11", label: "Nov 2026", income: 282000, costs: -140190, profit: 141810, estimate: true },
    ]);
  });

  it("pads the axis around zero", () => {
    // Round steps that always land on zero.
    expect(niceAxis([-143390, 282000])).toEqual({
      domain: [-200000, 300000],
      ticks: [-200000, -100000, 0, 100000, 200000, 300000],
    });
    expect(niceAxis([5, 10])).toEqual({ domain: [0, 10], ticks: [0, 2, 4, 6, 8, 10] });
    expect(niceAxis([0, 0])).toEqual({ domain: [0, 1], ticks: [0, 1] });
  });

  it("labels the zero line 0, not -0, when there are no costs", () => {
    expect(niceAxis([-0, 105000]).ticks.some((t) => Object.is(t, -0))).toBe(false);
  });
});
