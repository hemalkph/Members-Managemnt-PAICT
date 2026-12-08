import { describe, expect, it } from "vitest";
import { classTodos, paidChartRows, planCellState } from "@/lib/class-ops/desk";
import type { ClassRow } from "@/lib/class-ops/queries";

const row = (o: Partial<ClassRow>): ClassRow => ({
  class_id: "c",
  batch_id: "b",
  batch_name: "2027",
  name: "Physical",
  mode: "physical",
  is_active: true,
  paid: null,
  paid_at: null,
  paid_source: null,
  last_month: 103,
  expected: 103,
  tutes_this: 2,
  tutes_next: 0,
  ...o,
});
const noop = () => {};

describe("classTodos", () => {
  const classes = [
    row({ class_id: "a" }),
    row({ class_id: "b", tutes_next: 1 }),
    row({ class_id: "z", is_active: false }),
  ];
  it("asks for counts and plans, active classes only", () => {
    const items = classTodos({
      classes,
      isThisMonth: true,
      nextMonthLabel: "January",
      canEdit: true,
      onCount: noop,
      onPlan: noop,
    });
    expect(items.map((i) => [i.key, i.count, i.text])).toEqual([
      ["count", 2, "Count today's paid for 2 classes"],
      ["plan", 1, "Plan January tutes for 1 class"],
    ]);
    expect(items.every((i) => i.action)).toBe(true);
  });
  it("gives read-only users text without actions", () => {
    const items = classTodos({
      classes,
      isThisMonth: true,
      nextMonthLabel: "January",
      canEdit: false,
      onCount: noop,
      onPlan: noop,
    });
    expect(items.some((i) => i.action)).toBe(false);
  });
  it("asks for no counts in another month", () => {
    expect(
      classTodos({ classes, isThisMonth: false, nextMonthLabel: "x", canEdit: true, onCount: noop, onPlan: noop })[0]
        .key,
    ).toBe("plan");
  });
});

describe("paidChartRows", () => {
  it("pairs last month with so far, active only", () => {
    expect(paidChartRows([row({ class_id: "a", paid: 40 }), row({ class_id: "z", is_active: false })])).toEqual([
      { id: "a", name: "Physical", lastMonth: 103, soFar: 40 },
    ]);
  });
});

describe("planCellState", () => {
  const plan = [{ id: "p", classId: "a", month: "2027-01", tuteId: "t", name: "Theory", code: "T1" }];
  it("is inactive for an archived class", () => {
    expect(planCellState(row({ class_id: "a", is_active: false }), "2027-01", plan)).toBe("inactive");
  });
  it("is planned when the month has a tute", () => {
    expect(planCellState(row({ class_id: "a" }), "2027-01", plan)).toBe("planned");
  });
  it("needs tutes when the month has none", () => {
    expect(planCellState(row({ class_id: "a" }), "2027-02", plan)).toBe("needs");
  });
});
