// One student across the exams.

import type { GradeStep } from "@/lib/marks/types";

/** A row of mark_student_progress(). */
export type ProgressRow = {
  exam_id: string;
  name: string;
  exam_date: string | null;
  grades: GradeStep[];
  max_marks: number;
  on_exam: boolean;
  marked: number;
  waiting: number;
  total: number | null;
  place: number | null;
  students: number;
  average: number | null;
};

export type ProgressPoint = {
  examId: string;
  label: string;
  date: string | null;
  /** off: the student is not on this exam. */
  state: "complete" | "partial" | "waiting" | "absent" | "off";
  total: number | null;
  percent: number | null;
  grade: string | null;
  rank: number | null;
  /** How many have a final mark, and their average in percent. */
  of: number;
  average: number | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export const toPoints = (rows: ProgressRow[]): ProgressPoint[] =>
  rows.map((r) => {
    const percent = r.total === null ? null : (r.total * 100) / r.max_marks;
    return {
      examId: r.exam_id,
      label: r.name,
      date: r.exam_date,
      state: !r.on_exam
        ? "off"
        : percent !== null
          ? "complete"
          : !r.waiting
            ? "absent"
            : r.marked
              ? "partial"
              : "waiting",
      total: r.total,
      percent,
      grade: percent === null ? null : (r.grades.find((g) => percent >= g.min)?.grade ?? null),
      rank: r.place,
      of: r.students,
      average: r.average === null ? null : (r.average * 100) / r.max_marks,
    };
  });

/** The last final mark against the one before it, over any exam in between without one. */
export function trend(points: ProgressPoint[]): { change: number | null; best: number | null } {
  const done = points.flatMap((p) => (p.percent === null ? [] : [p.percent]));
  return {
    change: done.length > 1 ? round2(done.at(-1)! - done.at(-2)!) : null,
    best: done.length ? round2(Math.max(...done)) : null,
  };
}
