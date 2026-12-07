import type { AlCheckStatus } from "@/lib/al-results/types";

/** Picking a grade by hand means the result was found, for a student not yet checked or just claimed. */
export function statusAfterGrade(current: AlCheckStatus, grade: string): AlCheckStatus {
  return grade && (current === "pending" || current === "in_progress") ? "found" : current;
}

/** Selector for focus targets whose arrow keys belong to the control, not to student stepping. */
export const ARROW_KEY_WIDGETS = '[role="group"],[role="radiogroup"],[role="combobox"],[role="listbox"],[role="menu"],[role="tablist"]';

/** Whether an arrow or j/k press should move to another student. */
export function canStepStudents(key: { defaultPrevented: boolean; tag: string; inWidget: boolean }): boolean {
  if (key.defaultPrevented || key.inWidget) return false;
  const tag = key.tag.toUpperCase();
  return tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT";
}
