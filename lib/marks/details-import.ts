// What an upload of the student details file would change, sorted into groups to read.

import { nameKey } from "@/lib/marks/names";
import type { DetailRow } from "@/lib/marks/parse-details";
import type { StudentLite } from "@/lib/marks/types";

/** Rows sent in one request. */
export const IMPORT_CHUNK = 500;

export type ImportOutcome = {
  row_no: number;
  outcome: "new" | "updated" | "look";
  /** Each changed field as [old, new], or { reason } when a person must decide. */
  changes: { reason?: string } & Record<string, [unknown, unknown] | string | undefined>;
};

type Changes = ImportOutcome["changes"];
/** A row to save, with what was read about it, so nothing else is changed by it. */
export type ToSend = { row: DetailRow; seen?: Changes };
export type ChangedRow = { row: DetailRow; changes: [field: string, from: string, to: string][] };

export type ImportPlan = {
  fresh: DetailRow[];
  /** Saved students who get a detail that was empty. Students to check take everything from the file. */
  filled: ChangedRow[];
  /** Saved students whose name, year or district is not what the file says. They keep their own. */
  different: ChangedRow[];
  look: { row: DetailRow; reason: string }[];
  /** Students in the file who were saved before. */
  saved: number;
  /** Students whose number of papers written changed. It is the LMS's own count, so it follows the file. */
  papers: number;
  /** Each saved student with changes, as the file has them and with their own details kept. */
  updates: { file: ToSend; kept: ToSend | null }[];
};

const FIELDS: Record<string, string> = {
  full_name: "Name",
  student_no: "Student ID",
  email: "Email",
  exam_year: "Exam year",
  district: "District",
};

const listed = (changes: Changes) =>
  Object.entries(changes).flatMap(([field, pair]): ChangedRow["changes"] =>
    Array.isArray(pair) && FIELDS[field] ? [[FIELDS[field], String(pair[0] ?? ""), String(pair[1] ?? "")]] : [],
  );

/** Saved details that the file would replace. An empty one is only filled in, and papers written always follows the file. */
const replaced = (changes: Changes) =>
  Object.entries(changes).filter(
    ([field, pair]) => !changes.to_check && field !== "papers_written" && Array.isArray(pair) && pair[0] !== null && pair[0] !== "",
  );

/** The same row with the saved details put back. null when nothing is left to save. */
function keepSaved(row: DetailRow, changes: Changes): ToSend | null {
  const back = Object.fromEntries(replaced(changes));
  const old = (field: string) => (back[field] as [unknown, unknown] | undefined)?.[0];
  const seen = Object.fromEntries(Object.entries(changes).filter(([field]) => !(field in back)));
  if (!Object.keys(seen).length) return null;
  return {
    row: {
      ...row,
      name: (old("full_name") as string | undefined) ?? row.name,
      year: (old("exam_year") as number | undefined) ?? row.year,
      district: (old("district") as string | undefined) ?? row.district,
    },
    seen,
  };
}

export function planImport(rows: DetailRow[], outcomes: ImportOutcome[]): ImportPlan {
  const byNo = new Map(rows.map((r) => [r.rowNo, r]));
  const plan: ImportPlan = { fresh: [], filled: [], different: [], look: [], saved: 0, papers: 0, updates: [] };
  for (const { row_no, outcome, changes } of outcomes) {
    const row = byNo.get(row_no);
    if (!row) continue;
    if (outcome === "new") plan.fresh.push(row);
    else if (outcome === "look") plan.look.push({ row, reason: changes.reason ?? "Check this student" });
    else {
      const kept = keepSaved(row, changes);
      plan.updates.push({ file: { row, seen: changes }, kept });
      const filled = listed(kept?.seen ?? {});
      if (changes.to_check) filled.push(["To check", "Yes", "No"]);
      if (filled.length) plan.filled.push({ row, changes: filled });
      const other = listed(Object.fromEntries(replaced(changes)));
      if (other.length) plan.different.push({ row, changes: other });
      if (changes.papers_written) plan.papers++;
    }
  }
  plan.saved = rows.length - plan.fresh.length - plan.look.length;
  return plan;
}

/** What the save button sends. `held` are the new students not added because their name is saved already. */
export function toSave(plan: ImportPlan, useFile: boolean, held: ReadonlySet<number>): ToSend[] {
  return [
    ...plan.fresh.filter((r) => !held.has(r.rowNo)).map((row) => ({ row, seen: {} })),
    ...plan.updates.flatMap(({ file, kept }) => (useFile ? file : (kept ?? []))),
  ];
}

/**
 * New students whose name is saved already in the same exam year, by row. Two different IDs are two people,
 * so only a name where one of the two has no ID is asked about.
 */
export function sameNames(fresh: DetailRow[], saved: StudentLite[]): Map<number, StudentLite[]> {
  const byName = new Map<string, StudentLite[]>();
  for (const s of saved) {
    const key = nameKey(s.name);
    if (key) byName.set(`${s.year} ${key}`, [...(byName.get(`${s.year} ${key}`) ?? []), s]);
  }
  return new Map(
    fresh.flatMap((r) => {
      const same = (byName.get(`${r.year} ${nameKey(r.name)}`) ?? []).filter((s) => !r.studentNo || !s.no);
      return same.length ? [[r.rowNo, same] as const] : [];
    }),
  );
}

export const toImportRow = ({ row: r, seen }: ToSend) => ({
  row_no: r.rowNo,
  name: r.name,
  email: r.email,
  student_no: r.studentNo,
  exam_year: r.year,
  district: r.district,
  papers_written: r.papers,
  seen,
});

export function inChunks<T>(rows: T[], size = IMPORT_CHUNK): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
}
