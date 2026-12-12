// What a marker can still log on /work/marking, from the papers they marked on the desk.

import { setKey, type MarkingPart } from "@/lib/work/marking";
import type { Part } from "@/lib/marks/types";

export type MarkedPaper = { sheetId: string; centreId: string | null; kind: Part["kind"] };
export type Logged = { centreId: string; part: MarkingPart; count: number };
export type Counts = Partial<Record<MarkingPart, number>>;

/**
 * Per centre, the papers marked and not logged yet. The form takes full papers or MCQ and Essay for a
 * centre, never both, so a centre is in full papers only when every paper there was marked in both parts.
 */
export function markingLeft(
  marked: MarkedPaper[],
  logged: Logged[],
  can: Record<MarkingPart, boolean>,
): { left: Record<string, Counts>; noHall: number; logged: number } {
  const left: Record<string, Counts> = {};
  let before = 0;
  for (const centreId of new Set(marked.flatMap((p) => p.centreId ?? []))) {
    const here = marked.filter((p) => p.centreId === centreId);
    // A paper that is neither MCQ nor Essay is a whole one.
    const sheets = (kind: "mcq" | "essay") =>
      new Set(here.filter((p) => p.kind === kind || p.kind === "other").map((p) => p.sheetId));
    const done = (part: MarkingPart) =>
      logged.filter((l) => l.centreId === centreId && l.part === part).reduce((n, l) => n + l.count, 0);
    const [m, e] = [sheets("mcq"), sheets("essay")];
    const [loggedM, loggedE] = [done("mcq") + done("full"), done("essay") + done("full")];
    before += loggedM + loggedE;
    const mcq = Math.max(0, m.size - loggedM);
    const essay = Math.max(0, e.size - loggedE);
    const paired = m.size === e.size && [...m].every((id) => e.has(id)) && mcq === essay;
    const counts: Counts = can.full && paired ? { full: mcq } : { mcq, essay };
    const some = Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0));
    if (Object.keys(some).length) left[centreId] = some;
  }
  return { left, noHall: marked.filter((p) => !p.centreId).length, logged: before };
}

/** The paper set of an exam. By name only where the papers are not linked to any exam. */
export function matchExamToPaper<P extends { title: string; examIds: (string | null)[] }>(
  exam: { id: string; name: string },
  papers: P[],
): P | null {
  return (
    papers.find((p) => p.examIds.includes(exam.id)) ??
    papers.find((p) => p.examIds.every((id) => !id) && setKey(p.title) === setKey(exam.name)) ??
    null
  );
}
