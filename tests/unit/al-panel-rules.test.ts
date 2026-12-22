import { describe, expect, test } from "vitest";
import { alVisibleParts, canStepStudents, statusAfterGrade } from "@/lib/al-results/panel-rules";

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

describe("alVisibleParts", () => {
  test("a helper sees their students and the result form only", () => {
    const parts = alVisibleParts("helper");
    expect(parts.tabs).toEqual(["students"]);
    expect(parts.batchTools).toBe(false);
    expect(parts.cohorts).toBe(false);
    expect(parts.assignedFilter).toBe(false);
    expect(parts.selection).toBe(false);
    expect(parts.kpis).toBe("mine");
    expect(parts.drawer).toEqual({ nic: false, assign: false, verified: false, whatsapp: false, save: true });
  });
  test("a viewer looks but cannot save", () => {
    expect(alVisibleParts("viewer").drawer.save).toBe(false);
    expect(alVisibleParts("viewer").tabs).toEqual(["students", "submissions", "analytics", "insights", "team", "calls"]);
  });
  test("a manager sees everything", () => {
    const parts = alVisibleParts("manager");
    expect(parts.tabs).toEqual(["students", "submissions", "analytics", "insights", "team", "calls"]);
    expect(parts.batchTools).toBe(true);
    expect(parts.drawer).toEqual({ nic: true, assign: true, verified: true, whatsapp: true, save: true });
  });
});
