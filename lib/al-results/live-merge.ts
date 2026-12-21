import type { AlStudent } from "@/lib/al-results/types";

/** One change from the live feed, already read into a student (or just the id of a removed one). */
export type AlChange = { type: "UPSERT"; student: AlStudent } | { type: "DELETE"; id: string };

/** Past this many waiting changes (an import, an auto-split) the page reloads once instead. */
export const LIVE_REFRESH_THRESHOLD = 200;

/**
 * Apply live changes to the list on screen. Rows keep their place, new rows go to the end,
 * a change older than the row already shown is skipped, and nothing changed keeps the same array.
 */
export function mergeAlChanges(students: AlStudent[], changes: AlChange[]): AlStudent[] {
  if (changes.length === 0) return students;
  const latest = new Map<string, AlChange>();
  for (const c of changes) latest.set(c.type === "DELETE" ? c.id : c.student.id, c);

  let changed = false;
  const out: AlStudent[] = [];
  for (const s of students) {
    const c = latest.get(s.id);
    if (!c) {
      out.push(s);
      continue;
    }
    latest.delete(s.id);
    if (c.type === "DELETE") {
      changed = true;
      continue;
    }
    if (Date.parse(c.student.updatedAt) < Date.parse(s.updatedAt)) {
      out.push(s);
      continue;
    }
    changed = true;
    out.push(c.student);
  }
  for (const c of latest.values()) {
    if (c.type === "UPSERT") {
      changed = true;
      out.push(c.student);
    }
  }
  return changed ? out : students;
}
