import { describe, expect, test } from "vitest";
import { nameKey, nameRatio, nameScore, sameName } from "@/lib/marks/names";

describe("nameKey", () => {
  test("spaces, punctuation, initials and capitals do not matter", () => {
    expect(nameKey("  L.Nadee   EXAMPLE ")).toBe("l nadee example");
    expect(nameKey("O'Example-Perera 2")).toBe("o example perera");
  });
  test("fancy letters become plain ones and Sinhala letters stay", () => {
    expect(nameKey("𝐍𝐚𝐝𝐞𝐞 𝐄𝐱𝐚𝐦𝐩𝐥𝐞")).toBe("nadee example");
    expect(nameKey("නදී උදාහරණ")).toBe("නදී උදාහරණ");
  });
  test("a name in other letters gives an empty key", () => {
    expect(nameKey("மாதிரி")).toBe("");
  });
});

test("only the same name counts as a saved student", () => {
  const saved = [{ name: "Nadee  EXAMPLE" }, { name: "Nadee Example Perera" }, { name: "Example Nadee" }, { name: "மாதிரி" }];
  expect(sameName(" nadee example", saved)).toEqual([saved[0]]);
  // Names in other letters have no key, so they are never taken for each other.
  expect(sameName("வேறு", saved)).toEqual([]);
});

describe("how close two names are", () => {
  test("counts the letters in common blocks", () => {
    expect(nameRatio("abcd", "bcde")).toBe(0.75);
    expect(nameRatio("abc", "abc")).toBe(1);
    expect(nameRatio("abc", "xyz")).toBe(0);
  });
  test("the same words in another order are still close", () => {
    expect(nameScore("kasun madeup perera", "perera kasun madeup")).toBeGreaterThanOrEqual(0.9);
    expect(nameScore("k perera", "kasun perera")).toBeGreaterThan(0.5);
  });
  test("a small spelling slip is close, and another person is not", () => {
    expect(nameScore("nadeesha example", "nadeesa exampel")).toBeGreaterThanOrEqual(0.75);
    expect(nameScore("nadeesha example", "kasun madeup")).toBeLessThan(0.6);
  });
  test("a name with no readable letters never matches, not even itself", () => {
    expect(nameScore("", "")).toBe(0);
    expect(nameScore("", "kasun")).toBe(0);
    expect(nameRatio("", "")).toBe(0);
  });
});
