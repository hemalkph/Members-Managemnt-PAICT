import type { AlRole } from "@/lib/al-results/role";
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

export type AlTabKey = "students" | "submissions" | "analytics" | "insights" | "team" | "calls";

/** What each kind of person sees on A/L Results. Helpers get their students and the result form only. */
export function alVisibleParts(role: AlRole): {
  tabs: AlTabKey[];
  batchTools: boolean;
  /** The "Bought + came to class" style cohort tabs. */
  cohorts: boolean;
  kpis: "all" | "mine";
  assignedFilter: boolean;
  selection: boolean;
  drawer: { nic: boolean; assign: boolean; verified: boolean; whatsapp: boolean; save: boolean };
} {
  if (role === "helper") {
    return {
      tabs: ["students"],
      batchTools: false,
      cohorts: false,
      kpis: "mine",
      assignedFilter: false,
      selection: false,
      drawer: { nic: false, assign: false, verified: false, whatsapp: false, save: true },
    };
  }
  const manager = role === "manager";
  return {
    tabs: ["students", "submissions", "analytics", "insights", "team", "calls"],
    batchTools: true,
    cohorts: true,
    kpis: "all",
    assignedFilter: true,
    selection: manager,
    drawer: { nic: true, assign: true, verified: true, whatsapp: manager, save: manager },
  };
}

export type AlDrawerParts = ReturnType<typeof alVisibleParts>["drawer"];
