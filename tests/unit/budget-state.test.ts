import { describe, expect, it } from "vitest";
import { budgetState } from "@/lib/payments/budget";

describe("budgetState", () => {
  it("caps the drawn share at 100 and keeps the real overrun", () => {
    expect(budgetState(140_190, 0, 120_000)).toMatchObject({ pct: 100, over: 20_190, state: "over" });
  });

  it("is near once spent plus waiting reaches 90%", () => {
    expect(budgetState(100_000, 10_000, 120_000)).toMatchObject({ state: "near", pendingPct: 8, over: 0 });
  });

  it("is under below 90%", () => {
    expect(budgetState(60_000, 0, 120_000)).toMatchObject({ pct: 50, state: "under" });
  });

  it("has no state without a budget", () => {
    expect(budgetState(5_000, 0, 0)).toMatchObject({ state: "none", pct: 0, over: 0 });
  });
});
