import { expect, test } from "vitest";
import { estimateSharedSpecialsSheets, trayLetter } from "@/lib/post/contents";

test("trays are lettered A to Z, then AA, AB", () => {
  expect([0, 7, 25, 26, 27, 51, 52].map(trayLetter)).toEqual(["A", "H", "Z", "AA", "AB", "AZ", "BA"]);
});

test("shared-specials sheet estimate matches the 4-CSV December example (15 sheets)", () => {
  expect(
    estimateSharedSpecialsSheets([
      { kind: "bulk", parcels: 149 },
      { kind: "bulk", parcels: 2 },
      { kind: "bulk", parcels: 24 },
      { kind: "bulk", parcels: 14 },
      { kind: "special", parcels: 1 },
      { kind: "special", parcels: 1 },
      { kind: "special", parcels: 1 },
      { kind: "special", parcels: 1 },
    ]),
  ).toBe(15);
});
