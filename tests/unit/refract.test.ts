import { expect, it } from "vitest";
import { canRefract } from "@/lib/fx/refract";

it("refracts only in Chromium", () => {
  expect(canRefract({ userAgentData: { brands: [{ brand: "Chromium" }, { brand: "Google Chrome" }] } })).toBe(true);
  expect(canRefract({ userAgentData: { brands: [{ brand: "Not=A?Brand" }] } })).toBe(false);
  expect(canRefract({})).toBe(false);
  expect(canRefract(undefined)).toBe(false);
});
