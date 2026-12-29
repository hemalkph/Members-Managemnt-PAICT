import { expect, test } from "vitest";
import { trayCode, trayLetter } from "@/lib/post/contents";

test("trays are lettered A to Z, then AA, AB", () => {
  expect([0, 7, 25, 26, 27, 51, 52].map(trayLetter)).toEqual(["A", "H", "Z", "AA", "AB", "AZ", "BA"]);
  expect([trayCode(1, 1), trayCode(2, 1), trayCode(3, 28)]).toEqual(["A", "2A", "3AB"]);
});
