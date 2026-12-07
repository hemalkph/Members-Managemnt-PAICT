import { describe, expect, test } from "vitest";
import { canStepStudents, statusAfterGrade } from "@/lib/al-results/panel-rules";

describe("statusAfterGrade", () => {
  test("picking a grade marks a claimed or new student as found", () => {
    expect(statusAfterGrade("in_progress", "A")).toBe("found");
    expect(statusAfterGrade("pending", "B")).toBe("found");
  });
  test("other statuses and clearing the grade leave the status alone", () => {
    expect(statusAfterGrade("called", "A")).toBe("called");
    expect(statusAfterGrade("in_progress", "")).toBe("in_progress");
  });
});

describe("canStepStudents", () => {
  const key = { defaultPrevented: false, tag: "BODY", inWidget: false };
  test("plain arrow presses step students", () => {
    expect(canStepStudents(key)).toBe(true);
  });
  test("presses a control already used, typing, or keys inside a toggle group or select do not", () => {
    expect(canStepStudents({ ...key, defaultPrevented: true })).toBe(false);
    expect(canStepStudents({ ...key, tag: "input" })).toBe(false);
    expect(canStepStudents({ ...key, tag: "TEXTAREA" })).toBe(false);
    expect(canStepStudents({ ...key, inWidget: true })).toBe(false);
  });
});
