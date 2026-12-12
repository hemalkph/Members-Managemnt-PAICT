import { describe, expect, test } from "vitest";
import { nextStep, parseMark, searchCommand } from "@/lib/marks/mark-flow";

describe("typing a mark", () => {
  test.each([["30", 30], [" 21.75 ", 21.75], ["21,5", 21.5], ["0", 0], ["50", 50], ["7.", 7], [".5", 0.5], ["050", 50]])("%j is %d", (text, marks) => {
    expect(parseMark(text, 50)).toEqual({ ok: true, marks });
  });

  test.each([
    ["51", "The full marks are 50"],
    ["50.01", "The full marks are 50"],
    ["21.755", "Use up to two decimals"],
    ["", "Type a mark"],
    ["-1", "Type a number"],
    ["abc", "Type a number"],
    ["1e1", "Type a number"],
    ["2 1", "Type a number"],
    [".", "Type a number"],
    ["1,000", "Use up to two decimals"],
  ])("%j is refused", (text, reason) => {
    expect(parseMark(text, 50)).toEqual({ ok: false, reason });
  });
});

describe("Enter goes on", () => {
  const parts = ["mcq", "essay", "oral"];
  test("from the search through the papers being marked, and back", () => {
    expect(nextStep("search", parts, ["mcq", "essay"])).toBe("mcq");
    expect(nextStep("mcq", parts, ["mcq", "essay"])).toBe("essay");
    expect(nextStep("essay", parts, ["mcq", "essay"])).toBe("search");
  });
  test("past a paper that is not being marked", () => {
    expect(nextStep("mcq", parts, ["mcq", "oral"])).toBe("oral");
    expect(nextStep("search", parts, ["essay"])).toBe("essay");
    expect(nextStep("essay", parts, ["essay"])).toBe("search");
    expect(nextStep("search", parts, [])).toBe("search");
  });
});

test("only a lone @ or ? in the search is a command", () => {
  expect(searchCommand("@")).toBe("centre");
  expect(searchCommand("?")).toBe("shortcuts");
  for (const text of ["c", "chandi", "0001", "a@", "@a", "", "1", "2"]) expect(searchCommand(text), text).toBeNull();
});
