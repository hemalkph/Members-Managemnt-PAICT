import { expect, test } from "vitest";
import { adjustedChoices, estimateSharedSpecialsSheets, trayLetter } from "@/lib/post/contents";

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

test("contents put back to the class set leave nothing to save", () => {
  const base = [{ tute_id: "a", qty: 1 }, { tute_id: "b", qty: 2 }];
  expect(adjustedChoices(base, 1, [], {})).toEqual([]);
  // 2 copies of a is the class set once the parcel has two sets.
  expect(adjustedChoices(base, 2, [], { a: 2 })).toEqual([]);
  expect(adjustedChoices(base, 1, ["b", "gone"], { a: 3, gone: 1 })).toEqual([
    { action: "exclude", tute_id: "b" },
    { action: "final", tute_id: "a", qty: 3 },
  ]);
  // Another month's set is not known here, so nothing is dropped.
  expect(adjustedChoices(null, 1, ["gone"], { a: 1 })).toHaveLength(2);
});
