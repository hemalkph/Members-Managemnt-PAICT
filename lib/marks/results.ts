// What the Results view shows, worked out from the same rows the rest of the desk uses.

import type { Centre } from "@/lib/marks/details-queries";
import { rankRows, scoreRow, type Score } from "@/lib/marks/score";
import { buildIndex, searchStudents } from "@/lib/marks/search";
import { entryOf, type ExamConfig, type SheetRow } from "@/lib/marks/types";

/** A student with nothing waiting and at least one mark. The ranks count everyone, whatever is shown. */
export type Final = {
  row: SheetRow;
  score: Score & { total: number; percent: number };
  rank: number;
  hallRank: number;
};

export const WHO_WROTE = { all: "Everyone", full: "Full paper", one: "One paper" } as const;
export type WhoWrote = keyof typeof WHO_WROTE;

const byNo = (a: Final, b: Final) =>
  (a.row.student.no ?? "￿").localeCompare(b.row.student.no ?? "￿", "en", { numeric: true }) ||
  a.row.student.name.localeCompare(b.row.student.name);
const byRank = (a: Final, b: Final) => a.rank - b.rank || byNo(a, b);
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

export function finals(rows: SheetRow[], config: ExamConfig): Final[] {
  const { overall, byCentre } = rankRows(rows, config);
  return rows
    .flatMap((row) => {
      const score = scoreRow(row, config);
      const { total, percent } = score;
      if (total === null || percent === null) return [];
      return [
        {
          row,
          score: { ...score, total, percent },
          rank: overall.get(row.student.id)!,
          hallRank: byCentre.get(row.student.id)!,
        },
      ];
    })
    .sort(byRank);
}

export const ofWrote = (list: Final[], who: WhoWrote) =>
  who === "all" ? list : list.filter((r) => (r.score.wrote === "full") === (who === "full"));

/** "rank", "name", or the id of a part. */
export type FinalSort = { key: string; desc: boolean };

export function sortFinals(list: Final[], { key, desc }: FinalSort, config: Pick<ExamConfig, "parts">): Final[] {
  const way = desc ? -1 : 1;
  const isPart = config.parts.some((p) => p.id === key);
  const mark = (r: Final) => entryOf(r.row, key).marks;
  return [...list].sort((a, b) => {
    if (key === "name") return way * a.row.student.name.localeCompare(b.row.student.name) || byRank(a, b);
    if (!isPart) return way * (a.rank - b.rank) || byNo(a, b);
    const [x, y] = [mark(a), mark(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || byRank(a, b);
    return way * (x - y) || byRank(a, b);
  });
}

export function searchFinals(list: Final[], q: string): Final[] {
  if (!q.trim()) return list;
  const found = new Set(searchStudents(buildIndex(list.map((r) => r.row.student)), q, Infinity).map((s) => s.id));
  return list.filter((r) => found.has(r.row.student.id));
}

const idsOf = (list: Final[]) => list.map((r) => r.row.student.id);

export type SpreadStep = { from: number; to: number; grade: string; ids: string[] };

/** How many students are in each step of the final mark. 100 belongs to the last step. */
export function spread(list: Final[], config: Pick<ExamConfig, "grades">, step = 5): SpreadStep[] {
  const steps = 100 / step;
  return Array.from({ length: steps }, (_, i) => ({
    from: i * step,
    to: (i + 1) * step,
    grade: config.grades.find((g) => i * step >= g.min)?.grade ?? "",
    ids: idsOf(list.filter((r) => Math.min(Math.floor(r.score.percent / step), steps - 1) === i)),
  }));
}

export type HallResult = {
  id: string | null;
  name: string;
  /** Everyone of this hall on the exam, finished or not. */
  students: number;
  /** Those with a final mark. */
  ids: string[];
  average: number | null;
  passRate: number | null;
};

/** Best average first. A hall with no final marks has no average, and is last. */
export function byHall(
  rows: SheetRow[],
  config: ExamConfig,
  centres: Centre[],
  list = finals(rows, config),
): HallResult[] {
  const names = new Map(centres.map((c) => [c.id, c.name]));
  return [...new Set(rows.map((r) => r.centreId))]
    .map((id) => {
      const done = list.filter((r) => r.row.centreId === id);
      return {
        id,
        name: (id && names.get(id)) || "No hall",
        students: rows.filter((r) => r.centreId === id).length,
        ids: idsOf(done),
        average: done.length ? mean(done.map((r) => r.score.percent)) : null,
        passRate: done.length ? (done.filter((r) => r.score.pass).length / done.length) * 100 : null,
      };
    })
    .sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name));
}

export type PaperPair = { id: string; name: string; mcq: number; essay: number; grade: string };

/** Both papers in percent, for the students who wrote both. */
export function mcqVsEssay(list: Final[], config: Pick<ExamConfig, "parts">): PaperPair[] {
  const mcq = config.parts.find((p) => p.kind === "mcq");
  const essay = config.parts.find((p) => p.kind === "essay");
  if (!mcq || !essay) return [];
  return list.flatMap((r) => {
    const m = entryOf(r.row, mcq.id).marks;
    const e = entryOf(r.row, essay.id).marks;
    if (m === null || e === null) return [];
    return [
      {
        id: r.row.student.id,
        name: r.row.student.name,
        mcq: (m * 100) / mcq.max,
        essay: (e * 100) / essay.max,
        grade: r.score.grade ?? "",
      },
    ];
  });
}

/** Below these a difference is mostly chance. */
const ENOUGH = 10;
const ENOUGH_IN_HALL = 5;
const NEAR = 5;

export type Finding = { text: string; base: string; ids: string[] };

const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

/** Up to three things worth knowing, by fixed rules. The largest difference first, then who is close to passing. */
export function findings(list: Final[], config: ExamConfig, centres: Centre[]): Finding[] {
  if (list.length < ENOUGH) return [];
  const gaps: (Finding & { size: number })[] = [];

  const pairs = mcqVsEssay(list, config);
  if (pairs.length >= ENOUGH_IN_HALL) {
    const gap = mean(pairs.map((p) => p.mcq)) - mean(pairs.map((p) => p.essay));
    const size = Math.round(Math.abs(gap));
    const [low, high] = gap > 0 ? ["Essay", "MCQ"] : ["MCQ", "Essay"];
    gaps.push({
      size,
      text: `${low} is ${points(size)} below ${high}`,
      base: `${pairs.length} students who wrote both`,
      ids: pairs.map((p) => p.id),
    });
  }

  const halls = byHall(
    list.map((r) => r.row),
    config,
    centres,
    list,
  ).filter((h) => h.id && h.ids.length >= ENOUGH_IN_HALL);
  const [best, worst] = [halls[0], halls.at(-1)];
  if (halls.length > 1 && best && worst) {
    const size = Math.round(best.average! - worst.average!);
    gaps.push({
      size,
      text: `${best.name} averages ${points(size)} above ${worst.name}`,
      base: `${best.ids.length} and ${worst.ids.length} students`,
      ids: [...best.ids, ...worst.ids],
    });
  }

  const failed = list.filter((r) => !r.score.pass);
  const near = failed.filter((r) => r.score.percent >= config.passPercent - NEAR);
  return [
    ...gaps
      .filter((g) => g.size > 0)
      .sort((a, b) => b.size - a.size)
      .map(({ text, base, ids }) => ({ text, base, ids })),
    ...(near.length
      ? [
          {
            text: `${near.length} ${near.length === 1 ? "student is" : "students are"} within ${NEAR} points of passing`,
            base: `${failed.length} did not pass`,
            ids: idsOf(near),
          },
        ]
      : []),
  ];
}
