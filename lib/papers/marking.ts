// How the marking of one paper is going, from the same rows the Marks desk uses.

import { summarise } from "@/lib/marks/score";
import { entryOf, type Answer, type ExamConfig, type SheetRow } from "@/lib/marks/types";
import type { PaperPart } from "@/lib/papers";

export type PaperMarking = {
  examId: string;
  exam: string;
  /** The part this paper is marked as. null for a full paper. */
  part: string | null;
  locked: boolean;
  total: number;
  done: number;
  missing: number;
  /** In the order of the halls, so a hall keeps its colour. */
  halls: { id: string | null; name: string; total: number; done: number }[];
  grades: { grade: string; count: number }[];
  complete: number;
  average: number | null;
  passRate: number | null;
  highest: number | null;
  waiting: { name: string; count: number }[];
  online: { sheetId: string; partId: string; name: string; no: string | null; sentAt: string | null; mark: string }[];
};

export function paperMarking({
  rows,
  config,
  centres,
  part,
  names,
  answers,
}: {
  rows: SheetRow[];
  config: ExamConfig;
  centres: { id: string; name: string }[];
  part: PaperPart;
  names: ReadonlyMap<string, string>;
  answers: Answer[];
}): PaperMarking {
  const parts = part === "full" ? config.parts : config.parts.filter((p) => p.kind === part);
  const entries = (r: SheetRow) => parts.map((p) => entryOf(r, p.id));
  const isDone = (r: SheetRow) => parts.length > 0 && entries(r).every((e) => e.status !== "waiting");

  const order = new Map(centres.map((c, i) => [c.id, i]));
  const halls = [...new Set(rows.map((r) => r.centreId))]
    .sort((a, b) => (order.get(a ?? "") ?? 1e6) - (order.get(b ?? "") ?? 1e6))
    .map((id) => {
      const of = rows.filter((r) => r.centreId === id);
      return {
        id,
        name: centres.find((c) => c.id === id)?.name ?? "No hall",
        total: of.length,
        done: of.filter(isDone).length,
      };
    });

  const waiting = new Map<string, number>();
  for (const r of rows)
    for (const e of entries(r))
      if (e.status === "waiting" && e.assignedTo) waiting.set(e.assignedTo, (waiting.get(e.assignedTo) ?? 0) + 1);

  const sums = summarise(rows, config);
  const bySheet = new Map(rows.map((r) => [r.sheetId, r]));
  const partIds = new Set(parts.map((p) => p.id));
  const online = answers
    .filter((a) => partIds.has(a.partId) && bySheet.has(a.sheetId))
    .map((a) => {
      const r = bySheet.get(a.sheetId)!;
      const e = entryOf(r, a.partId);
      return {
        sheetId: a.sheetId,
        partId: a.partId,
        name: r.student.name,
        no: r.student.no,
        sentAt: a.sentAt,
        mark: e.status === "marked" ? String(e.marks) : e.status === "missing" ? "Did not write" : "Waiting",
      };
    })
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""));

  return {
    examId: config.examId,
    exam: config.label,
    part: part === "full" ? null : (parts[0]?.name ?? null),
    locked: config.state === "locked",
    total: rows.length,
    done: rows.filter(isDone).length,
    missing: rows.filter((r) => parts.length > 0 && entries(r).every((e) => e.status === "missing")).length,
    halls,
    grades: config.grades.map((g) => ({ grade: g.grade, count: sums.grades[g.grade] ?? 0 })),
    complete: sums.complete,
    average: sums.average,
    passRate: sums.passRate,
    highest: sums.highest,
    waiting: [...waiting]
      .map(([id, count]) => ({ name: names.get(id) ?? "A marker", count }))
      .sort((a, b) => b.count - a.count),
    online,
  };
}
