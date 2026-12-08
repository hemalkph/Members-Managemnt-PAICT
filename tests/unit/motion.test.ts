import { describe, expect, it } from "vitest";
import { DURATION, EASE, enterDelay, rowLayoutAllowed, tween } from "@/lib/motion";

describe("motion tokens", () => {
  it("uses one curve and three durations", () => {
    expect(EASE).toEqual([0.16, 1, 0.3, 1]);
    expect(DURATION).toEqual({ quick: 0.12, move: 0.22, sheet: 0.3, number: 0.6, chart: 0.7 });
    expect(tween("move", 0.1)).toEqual({ duration: 0.22, ease: EASE, delay: 0.1 });
  });
  it("staggers three entrance steps at most", () => {
    expect([0, 1, 2, 3, 9].map(enterDelay)).toEqual([0, 0.04, 0.08, 0.08, 0.08]);
  });
  it("only lays out short lists", () => {
    expect(rowLayoutAllowed(50)).toBe(true);
    expect(rowLayoutAllowed(51)).toBe(false);
  });
});
