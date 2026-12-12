// What an upload of the student details file would change, sorted into groups to read.

import type { DetailRow } from "@/lib/marks/parse-details";

/** Rows sent in one request. */
export const IMPORT_CHUNK = 500;

export type ImportOutcome = {
  row_no: number;
  outcome: "new" | "updated" | "look";
  /** Each changed field as [old, new], or { reason } when a person must decide. */
  changes: { reason?: string } & Record<string, [unknown, unknown] | string | undefined>;
};

export type ImportPlan = {
  fresh: DetailRow[];
  /** Name, ID, year, district or email changed. */
  changed: { row: DetailRow; changes: [field: string, from: string, to: string][] }[];
  /** Only the number of papers written went up. */
  papersOnly: DetailRow[];
  look: { row: DetailRow; reason: string }[];
  same: number;
  /** What was read for each row, sent back with the save so nothing else is changed by it. */
  seen: Map<number, ImportOutcome["changes"]>;
};

const FIELDS: Record<string, string> = {
  full_name: "Name",
  student_no: "Student ID",
  email: "Email",
  exam_year: "Exam year",
  district: "District",
  papers_written: "Papers written",
};

export function planImport(rows: DetailRow[], outcomes: ImportOutcome[]): ImportPlan {
  const byNo = new Map(rows.map((r) => [r.rowNo, r]));
  const plan: ImportPlan = {
    fresh: [],
    changed: [],
    papersOnly: [],
    look: [],
    same: rows.length - outcomes.length,
    seen: new Map(outcomes.map((o) => [o.row_no, o.changes])),
  };
  for (const o of outcomes) {
    const row = byNo.get(o.row_no);
    if (!row) continue;
    if (o.outcome === "new") plan.fresh.push(row);
    else if (o.outcome === "look") plan.look.push({ row, reason: o.changes.reason ?? "Check this student" });
    else {
      const changes = Object.entries(o.changes).flatMap(([field, pair]): [string, string, string][] =>
        Array.isArray(pair) && FIELDS[field] ? [[FIELDS[field], String(pair[0] ?? ""), String(pair[1] ?? "")]] : [],
      );
      if (changes.length === 1 && changes[0][0] === FIELDS.papers_written) plan.papersOnly.push(row);
      else plan.changed.push({ row, changes });
    }
  }
  return plan;
}

export const toImportRow = (r: DetailRow, seen?: ImportPlan["seen"]) => ({
  row_no: r.rowNo,
  name: r.name,
  email: r.email,
  student_no: r.studentNo,
  exam_year: r.year,
  district: r.district,
  papers_written: r.papers,
  seen: seen?.get(r.rowNo),
});

export function inChunks<T>(rows: T[], size = IMPORT_CHUNK): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
}
