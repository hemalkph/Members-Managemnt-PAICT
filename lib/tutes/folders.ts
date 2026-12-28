import type { GiveClass, GiveStudent, TuteStockRow } from "@/lib/supabase/database.types";

/** Tutes of the folder that are handed out now. */
export const givingNow = (c: GiveClass): string[] => c.tutes.filter((t) => !t.later).map((t) => t.id);

/** Still has to come to the table. A student who is owed a copy has been already. */
export const isWaiting = (s: GiveStudent, now: string[]): boolean => now.some((t) => !s.have.includes(t) && !s.owed.includes(t));

/**
 * What the database will do when these names are ticked, so the page can show it at once: every tute they do not have,
 * while copies last, and the rest owed in the order they were ticked.
 */
export function planGive(students: GiveStudent[], now: string[], free: (tute: string) => number, ids: string[]) {
  const moved: Record<string, number> = {};
  const owed: Record<string, number> = {};
  const next = new Map<string, GiveStudent>();
  for (const id of ids) {
    const s = students.find((x) => x.id === id);
    if (!s || !isWaiting(s, now)) continue;
    const mine = { ...s, have: [...s.have], owed: [...s.owed] };
    for (const t of now) {
      if (mine.have.includes(t) || mine.owed.includes(t)) continue;
      if (free(t) - (moved[t] ?? 0) > 0) {
        mine.have.push(t);
        moved[t] = (moved[t] ?? 0) + 1;
      } else {
        mine.owed.push(t);
        owed[t] = (owed[t] ?? 0) + 1;
      }
    }
    next.set(id, mine);
  }
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  return { students: students.map((s) => next.get(s.id) ?? s), served: [...next.keys()], moved, given: sum(moved), owed: sum(owed) };
}

/** What the folder says under its name. */
export function folderLine(c: GiveClass, waiting = c.waiting): { text: string; done: boolean } {
  const now = c.tutes.filter((t) => !t.later);
  const heads = Math.max(0, ...now.map((t) => t.heads));
  const owed = Math.max(0, ...now.map((t) => t.owed));
  if (!c.tutes.length) return { text: "No tutes yet", done: false };
  if (!now.length) return { text: "Given later", done: false };
  if (!c.listed) return { text: heads ? `${heads} given` : "No list yet", done: false };
  if (!c.students) return { text: c.posted ? "All by post" : "Nobody on the list", done: false };
  if (waiting) return { text: `${waiting} waiting`, done: false };
  if (owed) return { text: `${owed} still need a copy`, done: false };
  return { text: "All given", done: true };
}

/** Copies the folders still need of a tute, for classes that have their list. */
export function stillNeeded(classes: GiveClass[], tute: string): number {
  return classes.reduce((n, c) => {
    const t = c.listed ? c.tutes.find((x) => x.id === tute) : undefined;
    return t ? n + Math.max(c.students - t.given, 0) : n;
  }, 0);
}

/** The one thing worth saying about a tute on the shelf. */
export function shelfNote(row: Pick<TuteStockRow, "status" | "in_print" | "print_now">, free: number, need: number): { text: string; tone: "bad" | "warn" | "quiet" } | null {
  if (row.status === "not_counted") return { text: "Count it", tone: "warn" };
  if (need > free) return { text: `${need - free} short${row.in_print ? `, ${row.in_print} coming` : ""}`, tone: free <= 0 ? "bad" : "warn" };
  if (row.in_print) return { text: `${row.in_print} coming`, tone: "quiet" };
  if (row.print_now) return { text: `Print ${row.print_now}`, tone: "warn" };
  return null;
}

/** Old links to the tabs of the page before (alerts and the Paper Library still use them). */
export function paperOfTab(tab: string): "print" | "changes" | null {
  return tab === "plan" || tab === "jobs" ? "print" : tab === "history" ? "changes" : null;
}
