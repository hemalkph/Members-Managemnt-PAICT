import { expect, test } from "vitest";
import { trayLetter } from "@/lib/post/contents";

test("trays are lettered A to Z, then AA, AB", () => {
  expect([0, 7, 25, 26, 27, 51, 52].map(trayLetter)).toEqual(["A", "H", "Z", "AA", "AB", "AZ", "BA"]);
});
