// Totals, grades and ranks. The owner's rules: a student who wrote one paper keeps that mark as the
// final mark out of 100, and everyone is in one rank.

import { entryOf, type ExamConfig, type GradeStep, type SheetRow } from "@/lib/marks/types";

/** The A/L standard. S and above is a pass. */
export const DEFAULT_GRADES: GradeStep[] = [
  { grade: "A", min: 75 },
  { grade: "B", min: 65 },
  { grade: "C", min: 55 },
  { grade: "S", min: 35 },
  { grade: "F", min: 0 },
];
export const DEFAULT_PASS = 35;
export const DEFAULT_MAX = 50;
export const WROTE = { full: "Full paper", mcq: "MCQ only", essay: "Essay only" } as const;

export type Score = {
  /** waiting: nothing marked yet. partial: one paper marked, another still waiting. absent: wrote nothing. */
  state: "waiting" | "partial" | "complete" | "absent";
  wrote: "full" | "mcq" | "essay" | null;
  /** The real marks added up. For "partial" it is only what is marked so far. */
  total: number | null;
  max: number;
  percent: number | null;
  grade: string | null;
  pass: boolean | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function scoreRow(row: SheetRow, config: Pick<ExamConfig, "parts" | "grades" | "passPercent">): Score {
  const max = config.parts.reduce((sum, p) => sum + p.max, 0);
  const marked = config.parts.filter((p) => entryOf(row, p.id).status === "marked");
  const waiting = config.parts.some((p) => entryOf(row, p.id).status === "waiting");
  const total = marked.length ? round2(marked.reduce((sum, p) => sum + (entryOf(row, p.id).marks ?? 0), 0)) : null;
  const none = { wrote: null, max, percent: null, grade: null, pass: null };
  if (waiting) return { ...none, state: marked.length ? "partial" : "waiting", total };
  if (total === null) return { ...none, state: "absent", total };

  const percent = (total * 100) / max;
  const kinds = new Set(marked.map((p) => p.kind));
  const only = kinds.size === 1 ? [...kinds][0] : "other";
  return {
    state: "complete",
    wrote: marked.length === config.parts.length ? "full" : only === "other" ? null : only,
    total,
    max,
    percent,
    grade: config.grades.find((g) => percent >= g.min)?.grade ?? null,
    pass: percent >= config.passPercent,
  };
}

/** 1, 2, 2, 4 by final mark, among students with nothing waiting. */
export function rankRows(rows: SheetRow[], config: ExamConfig): { overall: Map<string, number>; byCentre: Map<string, number> } {
  const done = rows
    .map((r) => ({ id: r.student.id, centre: r.centreId, score: scoreRow(r, config) }))
    .filter((r) => r.score.state === "complete")
    .sort((a, b) => b.score.total! - a.score.total!);
  const rank = (list: typeof done, into: Map<string, number>) => {
    let place = 0;
    list.forEach((r, i) => {
      if (i === 0 || r.score.total !== list[i - 1].score.total) place = i + 1;
      into.set(r.id, place);
    });
    return into;
  };
  const byCentre = new Map<string, number>();
  for (const centre of new Set(done.map((r) => r.centre))) rank(done.filter((r) => r.centre === centre), byCentre);
  return { overall: rank(done, new Map()), byCentre };
}

export function summarise(rows: SheetRow[], config: ExamConfig) {
  const scores = rows.map((r) => scoreRow(r, config));
  const count = (state: Score["state"]) => scores.filter((s) => s.state === state).length;
  const done = scores.filter((s) => s.state === "complete");
  const totals = done.map((s) => s.total!).sort((a, b) => a - b);
  const pass = done.filter((s) => s.pass).length;
  const mid = totals.length >> 1;
  return {
    students: rows.length,
    complete: done.length,
    partial: count("partial"),
    waiting: count("waiting"),
    absent: count("absent"),
    pass,
    fail: done.length - pass,
    passRate: done.length ? (pass / done.length) * 100 : null,
    highest: totals.at(-1) ?? null,
    lowest: totals[0] ?? null,
    average: done.length ? round2(totals.reduce((a, b) => a + b, 0) / done.length) : null,
    median: !totals.length ? null : totals.length % 2 ? totals[mid] : round2((totals[mid - 1] + totals[mid]) / 2),
    grades: Object.fromEntries(config.grades.map((g) => [g.grade, done.filter((s) => s.grade === g.grade).length])),
  };
}
