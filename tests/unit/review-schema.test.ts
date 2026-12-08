import { describe, expect, it } from "vitest";
import { reviewSchema } from "@/lib/core/validation";

const one = { id: "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f", seen: "2026-12-08T10:00:00Z" };
const two = { id: "4f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f", seen: "2026-12-08T10:00:00Z" };
const ok = (v: unknown) => expect(reviewSchema.safeParse(v).success).toBe(true);
const bad = (v: unknown, msg: string) => {
  const r = reviewSchema.safeParse(v);
  expect(r.success).toBe(false);
  expect(r.error?.issues.map((i) => i.message)).toContain(msg);
};

describe("reviewSchema quantity", () => {
  it("accepts one approval with a new quantity and a reason", () => {
    ok({ items: [one], decision: "approved", comment: "Two pages blank", quantity: 6 });
    ok({ items: [one, two], decision: "approved", comment: "" });
  });
  it("refuses a quantity on several items, on other decisions, without a reason, or below 1", () => {
    bad({ items: [one, two], decision: "approved", comment: "x", quantity: 6 }, "Change one item at a time");
    bad({ items: [one], decision: "rejected", comment: "x", quantity: 6 }, "Change the quantity only while approving");
    bad({ items: [one], decision: "approved", comment: "", quantity: 6 }, "Say why the quantity changed");
    bad({ items: [one], decision: "approved", comment: "x", quantity: 0 }, "Quantity must be more than 0");
    bad({ items: [one], decision: "approved", comment: "x", quantity: 2.5 }, "Use a whole number");
  });
});
