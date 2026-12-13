// Who has which papers, and whether every paper that arrived is marked.

import { entryOf, marksIn, type PaperCount, type Part, type SheetRow, type StudentLite, type TeamMember } from "@/lib/marks/types";

export type Progress = { userId: string | null; partId: string; given: number; done: number; lastAt: string | null };

/** userId null holds the waiting papers nobody has. */
export function teamProgress(rows: SheetRow[], parts: Pick<Part, "id">[]): Progress[] {
  const out = new Map<string, Progress>();
  for (const row of rows)
    for (const { id: partId } of parts) {
      const e = entryOf(row, partId);
      // A paper that was not written has nothing to mark, so it is nobody's work unless it was given to them.
      const userId = e.assignedTo ?? (e.status === "marked" ? e.markedBy : null);
      if (!userId && e.status !== "waiting") continue;
      const key = `${userId}:${partId}`;
      const p = out.get(key) ?? { userId, partId, given: 0, done: 0, lastAt: null };
      p.given++;
      if (e.status !== "waiting") p.done++;
      if (e.markedAt && e.markedBy === userId && (!p.lastAt || Date.parse(e.markedAt) > Date.parse(p.lastAt))) p.lastAt = e.markedAt;
      out.set(key, p);
    }
  return [...out.values()];
}

export function parseIdList(text: string, students: StudentLite[]): { found: string[]; unknown: string[] } {
  const byNo = new Map(students.flatMap((s) => (s.no ? [[s.no.toUpperCase(), s.id] as const] : [])));
  const found = new Set<string>();
  const unknown = new Set<string>();
  for (const no of text.toUpperCase().split(/[\s,;]+/).filter(Boolean)) {
    const id = byNo.get(no);
    if (id) found.add(id);
    else unknown.add(no);
  }
  return { found: [...found], unknown: [...unknown] };
}

/** The same sums as mark_share in the database. */
export function splitCounts(total: number, people: number, custom?: number[]): number[] {
  if (custom) return custom;
  return Array.from({ length: people }, (_, i) => Math.floor(total / people) + (i < total % people ? 1 : 0));
}

/** Students whose chosen papers are all waiting and given to nobody. Only these can be shared out. */
export function freeStudents(rows: SheetRow[], partIds: string[], centreId: string | null): string[] {
  return rows
    .filter((r) => r.sheetId && (!centreId || r.centreId === centreId))
    .filter((r) => partIds.every((p) => entryOf(r, p).status === "waiting" && !entryOf(r, p).assignedTo))
    .map((r) => r.student.id);
}

/** The people who can be given every one of these students. */
export const markersFor = (team: TeamMember[], rows: SheetRow[]) =>
  team.filter((m) => m.canEdit && rows.every((r) => marksIn(m.halls, r.centreId)));

export function countGap(rows: SheetRow[], counts: PaperCount[]) {
  return counts.map((c) => {
    const marked = rows.filter((r) => r.centreId === c.centreId && entryOf(r, c.partId).status === "marked").length;
    return { ...c, marked, gap: c.received - marked };
  });
}
