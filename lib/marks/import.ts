// A marks workbook filled without the desk: reading it, finding its students, and what it would change.

import { parseXlsx, type XlsxSheet } from "@/lib/fees/xlsx";
import type { Centre } from "@/lib/marks/details-queries";
import { parseMark } from "@/lib/marks/mark-flow";
import { nameKey, nameScore } from "@/lib/marks/names";
import { partKind, type Entry, type EntryStatus, type Part, type SheetRow, type StudentLite } from "@/lib/marks/types";
import { parseCsv } from "@/lib/students/csv";

export type MarkFileRow = {
  rowNo: number;
  name: string;
  no: string;
  email: string;
  remark: string;
  /** null is a blank cell. A cell that is not a mark has no key here. */
  marks: Record<string, number | null>;
};
export type MarksFile = { rows: MarkFileRow[]; problems: string[] };

const FIELDS: Record<"name" | "id" | "email" | "remark", RegExp> = {
  name: /^(student |full )?name$/,
  id: /^(student )?(id|index|no|number)( no| number)?$/,
  email: /^(student )?e ?mail( address)?$/,
  remark: /^(remarks?|notes?|hall|centre)$/,
};
const heading = (cell: string) =>
  cell
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

/** The column of a paper: its own name, or a heading of the same kind, such as Essay for SE & Essay. */
function partColumn(row: string[], part: Part): number {
  const own = row.findIndex((c) => heading(c) === heading(part.name));
  return own >= 0 || part.kind === "other" ? own : row.findIndex((c) => partKind(c) === part.kind);
}

export function parseMarksSheets(sheets: XlsxSheet[], parts: Part[]): MarksFile {
  const names = parts.map((p) => p.name).join(" or ");
  for (const { rows } of sheets) {
    for (let at = 0; at < Math.min(rows.length, 10); at++) {
      const head = rows[at].map((c) => c ?? "");
      const col = Object.fromEntries(
        Object.entries(FIELDS).map(([key, re]) => [key, head.findIndex((c) => re.test(heading(c)))]),
      ) as Record<keyof typeof FIELDS, number>;
      const found = parts.map((part) => ({ part, at: partColumn(head, part) })).filter((p) => p.at >= 0);
      if (!found.length || (col.name < 0 && col.id < 0 && col.email < 0)) continue;
      for (const p of found) {
        const max = /\/\s*(\d+)/.exec(head[p.at])?.[1];
        if (max && Number(max) !== p.part.max)
          throw new Error(`${p.part.name} is out of ${max} in this file and out of ${p.part.max} here`);
      }
      return readRows(rows, at, col, found);
    }
  }
  throw new Error(`This file has no column for ${names}`);
}

function readRows(
  rows: string[][],
  at: number,
  col: Record<keyof typeof FIELDS, number>,
  papers: { part: Part; at: number }[],
): MarksFile {
  const problems: string[] = [];
  const out: MarkFileRow[] = [];
  rows.slice(at + 1).forEach((cells, i) => {
    const cell = (index: number) => (index >= 0 ? (cells[index] ?? "").trim() : "");
    const name = cell(col.name).replace(/\s+/g, " ");
    // The two templates have the ID and the email in each other's column.
    const ids = [cell(col.id), cell(col.email)];
    const email = ids.find((v) => v.includes("@"))?.toLowerCase() ?? "";
    const no =
      ids
        .find((v) => /\d/.test(v) && !v.includes("@"))
        ?.replace(/\.0+$/, "")
        .toUpperCase() ?? "";
    if (!name && !no && !email) return;
    const rowNo = at + 2 + i;
    const marks: MarkFileRow["marks"] = {};
    for (const { part, at: index } of papers) {
      // Our own Excel file says it in words.
      const text = cell(index).replace(/^did not write$/i, "");
      // Excel keeps 21.9 as 21.900000000000002.
      const mark = parseMark(/^\d*\.\d{6,}$/.test(text) ? String(Number(Number(text).toFixed(6))) : text, part.max);
      if (!text) marks[part.id] = null;
      else if (mark.ok) marks[part.id] = mark.marks;
      else problems.push(`${name || no || email}, ${part.name} ${text.slice(0, 20)}: ${mark.reason}`);
    }
    out.push({ rowNo, name, no, email, remark: cell(col.remark), marks });
  });
  if (!out.length) throw new Error("There are no marks in this file");
  return { rows: out, problems };
}

export async function parseMarksFile(fileName: string, buffer: ArrayBuffer, parts: Part[]): Promise<MarksFile> {
  if (/\.xlsx$/i.test(fileName)) return parseMarksSheets(await parseXlsx(buffer), parts);
  if (/\.csv$/i.test(fileName))
    return parseMarksSheets([{ name: fileName, rows: parseCsv(new TextDecoder().decode(buffer)) }], parts);
  throw new Error("Choose an Excel (.xlsx) or CSV file");
}

// ---------------------------------------------------------------- students

/**
 * ready: the ID or the email says who it is. suggest: one student has exactly this name.
 * check: the ID, the email and the name do not agree. choose: close names. new: nobody is close.
 */
export type Match = { kind: "ready" | "check" | "suggest" | "choose" | "new"; students: StudentLite[]; why: string };

const SAME_PERSON = 0.6;
const CLOSE = 0.75;
const MOST = 4;

/** `emails` gives the student of an email, for the emails of the file. A name alone is never certain. */
export function matchRow(
  row: MarkFileRow,
  students: StudentLite[],
  emails: ReadonlyMap<string, string>,
  year: number | null,
): Match {
  const key = nameKey(row.name);
  const near = students
    .filter((s) => key && (!year || s.year === year))
    .map((s) => ({ s, score: nameScore(key, nameKey(s.name)) }))
    .filter((x) => x.score >= CLOSE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MOST)
    .map((x) => x.s);
  const byNo = row.no ? students.find((s) => s.no === row.no) : undefined;
  const emailOf = row.email ? emails.get(row.email) : undefined;
  const byEmail = emailOf ? students.find((s) => s.id === emailOf) : undefined;
  const sure = byNo ?? byEmail;
  const and = (...first: StudentLite[]) => [...new Set([...first, ...near])];

  if (byNo && byEmail && byNo !== byEmail)
    return { kind: "check", students: and(byNo, byEmail), why: "The ID and the email are of two students" };
  if (sure) {
    if (!key || nameScore(key, nameKey(sure.name)) >= SAME_PERSON) return { kind: "ready", students: [sure], why: "" };
    return {
      kind: "check",
      students: and(sure),
      why: `The ${byNo ? "ID" : "email"} is of a student with another name`,
    };
  }
  if (row.no) return { kind: "check", students: near, why: `No student has the ID ${row.no}` };
  const exact = near.filter((s) => nameKey(s.name) === key);
  if (exact.length === 1) return { kind: "suggest", students: exact, why: "Exactly the same name" };
  if (near.length)
    return {
      kind: "choose",
      students: near,
      why: exact.length ? "More than one student has this name" : "Close names",
    };
  return { kind: "new", students: [], why: "No student has a close name" };
}

/** The ID for a student added from the file. One that someone has already would give that person instead of a new one. */
export const newStudentNo = (no: string, students: Iterable<StudentLite>): string =>
  [...students].some((s) => s.no === no) ? "" : no;

/** A student, or what else to do with a row. A row without a choice is not decided yet. */
export type Choice = { student: string } | "new" | "skip";
export type Choices = Record<number, Choice>;

/** Rows that chose the same student, as row number to the other rows. */
export function chosenTwice(choices: Choices): Map<number, number[]> {
  const groups = new Map<string, number[]>();
  for (const [rowNo, c] of Object.entries(choices))
    if (typeof c === "object") groups.set(c.student, [...(groups.get(c.student) ?? []), Number(rowNo)]);
  return new Map(
    [...groups.values()]
      .filter((g) => g.length > 1)
      .flatMap((g) => g.map((n) => [n, g.filter((o) => o !== n)] as const)),
  );
}

// ---------------------------------------------------------------- halls

/** The hall a remark names. No remark means the student wrote online. null: it is only a remark. */
export function hallFor(remark: string, centres: Centre[]): string | null {
  const text = nameKey(remark);
  const hall = centres.find(
    (c) => c.active && (text ? text.length >= 4 && nameKey(c.name).includes(text) : /online/i.test(c.name)),
  );
  return hall?.id ?? null;
}

// ---------------------------------------------------------------- changes

export type Settled = { row: MarkFileRow; studentId: string };
export type FileEdit = {
  studentId: string;
  partId: string;
  status: EntryStatus;
  marks: number | null;
  version: number;
};
export type MarksPlan = {
  edits: FileEdit[];
  /** The desk already has another mark. It stays unless someone chooses the file. */
  differs: (FileEdit & { desk: Entry })[];
  same: number;
  /** Rows without a mark. */
  empty: number;
};

export function planMarks(
  lines: Settled[],
  rows: ReadonlyMap<string, SheetRow>,
  parts: Part[],
  blanks: "missing" | "waiting",
): MarksPlan {
  const plan: MarksPlan = { edits: [], differs: [], same: 0, empty: 0 };
  for (const { row, studentId } of lines) {
    if (!Object.values(row.marks).some((m) => m !== null)) {
      plan.empty++;
      continue;
    }
    const sheet = rows.get(studentId);
    for (const part of parts) {
      const marks = row.marks[part.id];
      if (marks === undefined || (marks === null && blanks === "waiting")) continue;
      const desk = sheet?.entries[part.id];
      const edit: FileEdit = {
        studentId,
        partId: part.id,
        status: marks === null ? "missing" : "marked",
        marks,
        version: desk?.version ?? 0,
      };
      if (!desk || desk.status === "waiting") plan.edits.push(edit);
      else if (desk.status === edit.status && desk.marks === edit.marks) plan.same++;
      // A blank cell never takes a mark away.
      else if (marks !== null) plan.differs.push({ ...edit, desk });
    }
  }
  return plan;
}
