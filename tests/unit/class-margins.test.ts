import { describe, expect, test } from "vitest";
import { allocateCost, buildClassMargins, equalShares, type Share } from "@/lib/money/allocation";

const A = "a0000000-0000-0000-0000-000000000001";
const B = "b0000000-0000-0000-0000-000000000002";
const C = "c0000000-0000-0000-0000-000000000003";

describe("allocateCost", () => {
  test("10,000 cents split three ways equally gives 3,334 + 3,333 + 3,333", () => {
    const r = allocateCost(10000, equalShares([C, A, B]));
    expect(r.lines.map((l) => l.cents).sort((x, y) => y - x)).toEqual([3334, 3333, 3333]);
    expect(r.lines.find((l) => l.classId === A)!.cents).toBe(3334);
    expect(r.unallocatedCents).toBe(0);
  });

  test("an uneven total gives the leftover cents by largest remainder, then class id", () => {
    const r = allocateCost(100, [
      { classId: B, bp: 3333 },
      { classId: A, bp: 3333 },
      { classId: C, bp: 3334 },
    ]);
    expect(r.lines).toEqual([
      { classId: B, cents: 33 },
      { classId: A, cents: 33 },
      { classId: C, cents: 34 },
    ]);
    // Equal remainders: the lower class id gets the spare cent.
    const tie = allocateCost(101, [
      { classId: B, bp: 5000 },
      { classId: A, bp: 5000 },
    ]);
    expect(tie.lines).toEqual([
      { classId: B, cents: 50 },
      { classId: A, cents: 51 },
    ]);
  });

  test("a partial split keeps the rest unallocated, and the cents always add up", () => {
    const r = allocateCost(10001, [{ classId: A, bp: 2500 }]);
    expect(r.lines[0].cents + r.unallocatedCents).toBe(10001);
    expect(r.lines[0].cents).toBe(2500);
  });

  test("an oversubscribed or repeated split is refused", () => {
    expect(() =>
      allocateCost(100, [
        { classId: A, bp: 6000 },
        { classId: B, bp: 5000 },
      ]),
    ).toThrow(/more than 100%/);
    expect(() =>
      allocateCost(100, [
        { classId: A, bp: 50 },
        { classId: A, bp: 50 },
      ]),
    ).toThrow(/one share/);
    expect(() => allocateCost(10.5, [])).toThrow();
  });
});

describe("class margins", () => {
  const splits = new Map<string, Share[]>([["print:shared", equalShares([A, B])]]);
  const report = buildClassMargins(
    [
      { classId: A, name: "Theory", income: 50000 },
      { classId: B, name: "Revision", income: 30000 },
      { classId: C, name: "Paper class", income: null },
    ],
    [
      { source: "expense:direct", label: "Markers", amount: 1200, classId: A },
      { source: "print:shared", label: "Printing", amount: 3000.01, classId: null },
      { source: "post:round", label: "Speed Post", amount: 800, classId: null },
      { source: "staff:2027-01", label: "Staff pay", amount: 40000, classId: null, estimate: true },
    ],
    splits,
  );

  test("direct costs go to their class first and a shared print job is split", () => {
    const a = report.classes.find((c) => c.classId === A)!;
    const b = report.classes.find((c) => c.classId === B)!;
    expect(a.directCents).toBe(120000);
    expect(a.allocatedCents + b.allocatedCents).toBe(300001);
  });

  test("a missing fee is flagged, not counted as income", () => {
    const c = report.classes.find((x) => x.classId === C)!;
    expect(c.incomeMissing).toBe(true);
    expect(c.incomeCents).toBe(0);
  });

  test("unsplit costs and estimated staff pay stay unallocated and marked", () => {
    expect(report.unallocated.map((u) => u.source).sort()).toEqual(["post:round", "staff:2027-01"]);
    expect(report.unallocated.find((u) => u.source === "staff:2027-01")!.estimate).toBe(true);
  });

  test("class margins minus unallocated costs equal the month's profit", () => {
    const margins = report.classes.reduce((n, c) => n + c.marginCents, 0);
    expect(margins - report.unallocatedCents).toBe(report.profitCents);
    expect(report.profitCents).toBe(8000000 - 120000 - 300001 - 80000 - 4000000);
  });
});
