import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accruedCents, estimateEarnings, toCents } from "@/lib/work/earnings";

const read = (p: string) => readFileSync(p, "utf8");

describe("member earnings estimate", () => {
  it("adds approved work to the salary and keeps pending work conditional", () => {
    // Salary 10,000, approved 2,000, pending 500, rejected 300 (never passed in).
    expect(estimateEarnings(toCents(10_000), toCents(2_000), toCents(500))).toEqual({
      baseCents: 1_200_000,
      possibleCents: 1_250_000,
    });
  });

  it("counts only work when the salary has not started yet", () => {
    expect(estimateEarnings(0, toCents(2_000), 0)).toEqual({ baseCents: 200_000, possibleCents: 200_000 });
  });

  it("keeps rupee amounts exact in cents", () => {
    expect(toCents("1234.56")).toBe(123_456);
    expect(toCents(0.1) + toCents(0.2)).toBe(toCents(0.3));
    expect(toCents(null)).toBe(0);
  });

  it("builds the salary up from the 11th to the 10th", () => {
    const fixed = toCents(10_000);
    expect(accruedCents(fixed, 1, 30)).toBe(33_333); // the 11th
    expect(accruedCents(fixed, 30, 30)).toBe(fixed); // the 10th
    expect(accruedCents(fixed, 0, 30)).toBe(0); // a future pay month
    expect(accruedCents(fixed, 45, 30)).toBe(fixed);
  });

  it("never adds the built-up salary to the estimate", () => {
    const src = read("components/member/earnings-breakdown.tsx");
    expect(src).toMatch(/estimateEarnings\(fixed, toCents\(approved\), toCents\(pending\)\)/);
    expect(src).not.toMatch(/baseCents\s*\+/);
  });

  it("respects both visibility switches on Dashboard and My work", () => {
    for (const page of ["app/(app)/dashboard/page.tsx", "app/(app)/work/page.tsx"]) {
      const src = read(page);
      expect(src).toMatch(/SHOW_MEMBERS_THEIR_EARNINGS && MEMBERS_CAN_SEE_PAYSLIPS\s*\?\s*getLastPayslip/);
      // The breakdown only renders behind the earnings switch.
      const at = src.indexOf("<EarningsBreakdown");
      expect(src.slice(Math.max(0, at - 260), at)).toMatch(/SHOW_MEMBERS_THEIR_EARNINGS|showPhone/);
    }
  });
});
