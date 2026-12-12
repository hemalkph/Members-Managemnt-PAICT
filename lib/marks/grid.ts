// What the All students list shows, in Student ID order.

import { buildIndex, searchStudents } from "@/lib/marks/search";
import { entryOf, type ExamConfig, type SheetRow } from "@/lib/marks/types";

export const GRID_FILTERS = {
  all: "All",
  mine: "Mine",
  waiting: "Waiting",
  partial: "One paper left",
  done: "Done",
  missing: "Did not write",
  check: "To check",
} as const;
export type GridFilter = keyof typeof GRID_FILTERS;

export function matchesFilter(row: SheetRow, filter: GridFilter, me: string, config: Pick<ExamConfig, "parts">): boolean {
  const entries = config.parts.map((p) => entryOf(row, p.id));
  const waiting = entries.filter((e) => e.status === "waiting").length;
  switch (filter) {
    case "all":
      return true;
    case "mine":
      return entries.some((e) => e.assignedTo === me || e.markedBy === me);
    case "waiting":
      return waiting > 0;
    case "partial":
      return waiting > 0 && entries.some((e) => e.status === "marked");
    case "done":
      return waiting === 0;
    case "missing":
      return entries.some((e) => e.status === "missing");
    case "check":
      return row.student.toCheck;
  }
}

const byNo = (a: SheetRow, b: SheetRow) =>
  (a.student.no ?? "￿").localeCompare(b.student.no ?? "￿", "en", { numeric: true }) ||
  a.student.name.localeCompare(b.student.name);

export function filterRows(
  rows: SheetRow[],
  f: { filter: GridFilter; centreId: string | null; q: string; me: string; config: Pick<ExamConfig, "parts"> },
): SheetRow[] {
  const found = f.q.trim() ? new Set(searchStudents(buildIndex(rows.map((r) => r.student)), f.q, Infinity).map((s) => s.id)) : null;
  return rows
    .filter(
      (r) =>
        (!found || found.has(r.student.id)) &&
        (!f.centreId || r.centreId === f.centreId) &&
        matchesFilter(r, f.filter, f.me, f.config),
    )
    .sort(byNo);
}
