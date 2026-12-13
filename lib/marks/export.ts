// The files made from the marks: the one the LMS accepts, and one for Excel with any columns.

import { dateInColombo } from "@/lib/core/month";
import { rankRows, scoreRow, WROTE, type Score } from "@/lib/marks/score";
import { entryOf, type ExamConfig, type SheetRow } from "@/lib/marks/types";
import { toCsv } from "@/lib/students/csv";

export type ExportKind = "lms" | "excel";
export type ExportColumn = { key: string; heading: string };
export type ExportFilters = {
  status: "any" | "done" | "open";
  wrote: "any" | "full" | "one" | "mcq" | "essay";
  result: "any" | "pass" | "fail";
  /** Empty is every grade. */
  grades: string[];
  /** Empty is every hall, "" is no hall. */
  halls: string[];
  from: number | null;
  to: number | null;
};
export type ExportSort = "no" | "rank" | "name" | "hall";
export type ExportSetup = { kind: ExportKind; columns: ExportColumn[]; filters: ExportFilters; sort: ExportSort };
export type ExportTable = {
  headings: string[];
  cells: string[][];
  /** The student of each line. */
  ids: string[];
  leftOut: { id: string; name: string; reason: string }[];
};

export const EVERYONE: ExportFilters = {
  status: "any",
  wrote: "any",
  result: "any",
  grades: [],
  halls: [],
  from: null,
  to: null,
};
const STATUS: Record<Score["state"], string> = {
  complete: "Done",
  partial: "One paper left",
  waiting: "Waiting",
  absent: "Did not write",
};
const PART = "part:";
type Parts = Pick<ExamConfig, "parts">;

/** Every column there is, with the name shown in the window and the heading it starts with. */
export function allColumns({ parts }: Parts): (ExportColumn & { label: string })[] {
  const column = (key: string, label: string, heading = label) => ({ key, label, heading });
  return [
    column("index", "Student ID", "Index"),
    column("name", "Name"),
    column("email", "Email (LMS)", "Email"),
    column("formEmail", "Email typed in the Google Form", "Form email"),
    column("year", "Exam year"),
    column("district", "District"),
    column("hall", "Hall"),
    // By name, so the choice still fits the next exam.
    ...parts.map((p) => column(PART + p.name, p.name)),
    column("final", "Final mark", "Marks"),
    column("wrote", "Paper written"),
    column("grade", "Grade"),
    column("result", "Pass or fail", "Result"),
    column("rank", "Rank"),
    column("hallRank", "Hall rank"),
    column("status", "Status"),
    column("remarks", "Remarks"),
    column("markedBy", "Marked by"),
    column("markedOn", "Marked on"),
  ];
}

/** The columns to start from. The LMS ones are the file the LMS accepts. */
export function columnsFor(kind: ExportKind, config: Parts, all = false): ExportColumn[] {
  const start =
    kind === "lms" ? ["index", "final"] : ["index", "name", "hall", "final", "wrote", "grade", "result", "rank"];
  return allColumns(config)
    .filter((c) => all || start.includes(c.key) || (kind === "excel" && c.key.startsWith(PART)))
    .map(({ key, heading }) => ({ key, heading }));
}

/** The columns kept in the browser. A paper this exam does not have is left out. */
export function readColumns(saved: string | null, kind: ExportKind, config: Parts): ExportColumn[] {
  const known = new Set(allColumns(config).map((c) => c.key));
  try {
    const list: unknown = JSON.parse(saved ?? "");
    const columns = (Array.isArray(list) ? list : []).flatMap((c): ExportColumn[] =>
      typeof c?.heading === "string" && known.delete(c.key) ? [{ key: c.key, heading: c.heading.slice(0, 60) }] : [],
    );
    if (columns.length) return columns;
  } catch {
    // Nothing kept yet, or something else wrote there.
  }
  return columnsFor(kind, config);
}

const isMark = (key: string) => key === "final" || key.startsWith(PART);

/** Why this file cannot be made, or null. */
export function setupProblem({ kind, columns }: Pick<ExportSetup, "kind" | "columns">): string | null {
  if (!columns.length) return "Choose a column";
  const seen = new Set<string>();
  for (const { heading } of columns) {
    const name = heading.trim();
    if (!name) return "Every column needs a heading";
    if (seen.has(name.toLowerCase())) return `Two columns have the heading ${name}`;
    seen.add(name.toLowerCase());
  }
  if (kind === "lms" && !(columns.some((c) => c.key === "index") && columns.some((c) => isMark(c.key))))
    return "An LMS file needs the Student ID and a mark";
  return null;
}

const LAST = "￿";
const compare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function buildExport(
  rows: SheetRow[],
  { kind, columns, filters: f, sort }: ExportSetup,
  about: {
    config: ExamConfig;
    halls: ReadonlyMap<string, string>;
    people: ReadonlyMap<string, string>;
    emails: ReadonlyMap<string, string>;
    /** The emails typed in the Google Forms, each student's in a list. */
    formEmails?: ReadonlyMap<string, string[]>;
  },
): ExportTable {
  const { config } = about;
  const ranks = rankRows(rows, config);
  const hall = (r: SheetRow) => (r.centreId && about.halls.get(r.centreId)) || "";

  const chosen = rows
    .map((row) => ({ row, score: scoreRow(row, config) }))
    .filter(({ row, score: s }) => {
      const finished = s.state === "complete" || s.state === "absent";
      const inRange =
        (f.from === null && f.to === null) ||
        (s.state === "complete" && s.total! >= (f.from ?? 0) && s.total! <= (f.to ?? Infinity));
      return (
        // An LMS file only ever has finished students, and says who is left out for it.
        (kind === "lms" || f.status === "any" || finished === (f.status === "done")) &&
        (f.wrote === "any" || (f.wrote === "one" ? s.wrote === "mcq" || s.wrote === "essay" : s.wrote === f.wrote)) &&
        (f.result === "any" || s.pass === (f.result === "pass")) &&
        (!f.grades.length || (s.grade !== null && f.grades.includes(s.grade))) &&
        (!f.halls.length || f.halls.includes(row.centreId ?? "")) &&
        inRange
      );
    })
    .sort((a, b) => {
      const first =
        sort === "rank"
          ? (ranks.overall.get(a.row.student.id) ?? Infinity) - (ranks.overall.get(b.row.student.id) ?? Infinity) || 0
          : sort === "name"
            ? compare(a.row.student.name, b.row.student.name)
            : sort === "hall"
              ? compare(hall(a.row) || LAST, hall(b.row) || LAST)
              : 0;
      return (
        first ||
        compare(a.row.student.no ?? LAST, b.row.student.no ?? LAST) ||
        compare(a.row.student.name, b.row.student.name)
      );
    });

  const cell = (key: string, row: SheetRow, s: Score): string => {
    const { student } = row;
    if (key.startsWith(PART)) {
      const part = config.parts.find((p) => PART + p.name === key);
      const entry = part && entryOf(row, part.id);
      if (entry?.status === "marked") return String(entry.marks);
      // An empty cell in Excel means nobody has marked it yet. The LMS takes numbers only.
      return entry?.status === "missing" && kind === "excel" ? "Did not write" : "";
    }
    const entries = config.parts.map((p) => entryOf(row, p.id)).filter((e) => e.status !== "waiting");
    switch (key) {
      case "index":
        return student.no ?? "";
      case "name":
        return student.name;
      case "email":
        return about.emails.get(student.id) ?? "";
      case "formEmail": {
        // Only the ones that differ from the LMS email, so no email is written twice.
        const lms = (about.emails.get(student.id) ?? "").toLowerCase();
        return (about.formEmails?.get(student.id) ?? []).filter((m) => m !== lms).join(", ");
      }
      case "year":
        return String(student.year);
      case "district":
        return student.district;
      case "hall":
        return hall(row);
      case "final":
        return s.state === "complete" ? String(s.total) : "";
      case "wrote":
        return s.wrote ? WROTE[s.wrote] : "";
      case "grade":
        return s.grade ?? "";
      case "result":
        return s.pass === null ? "" : s.pass ? "Pass" : "Fail";
      case "rank":
        return String(ranks.overall.get(student.id) ?? "");
      case "hallRank":
        return String((row.centreId && ranks.byCentre.get(student.id)) || "");
      case "status":
        return STATUS[s.state];
      case "remarks":
        return row.remarks;
      case "markedBy":
        return [...new Set(entries.flatMap((e) => (e.markedBy && about.people.get(e.markedBy)) || []))].join(", ");
      case "markedOn": {
        const last = entries
          .flatMap((e) => e.markedAt ?? [])
          .sort((a, b) => Date.parse(a) - Date.parse(b))
          .at(-1);
        return last ? dateInColombo(last) : "";
      }
      default:
        return "";
    }
  };

  const cells: string[][] = [];
  const ids: string[] = [];
  const leftOut: ExportTable["leftOut"] = [];
  for (const { row, score } of chosen) {
    const line = columns.map((c) => cell(c.key, row, score));
    if (kind === "lms") {
      const empty = columns.find((c, i) => isMark(c.key) && !line[i]);
      const reason =
        score.state === "absent"
          ? "Did not write"
          : score.state === "waiting"
            ? "Not marked yet"
            : score.state === "partial"
              ? "One paper is not marked yet"
              : !row.student.no
                ? "No Student ID"
                : empty
                  ? `No mark for ${empty.key.slice(PART.length)}`
                  : null;
      if (reason) {
        leftOut.push({ id: row.student.id, name: row.student.name, reason });
        continue;
      }
    }
    cells.push(line);
    ids.push(row.student.id);
  }
  return { headings: columns.map((c) => c.heading.trim()), cells, ids, leftOut };
}

/** A cell that Excel would run as a formula is kept as text. A number such as -5 is safe. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v) ? `'${v}` : v);

export function toFile(kind: ExportKind, { headings, cells }: Pick<ExportTable, "headings" | "cells">): string {
  const lines = [headings, ...cells].map((line) => line.map(safe));
  if (kind === "excel") return toCsv(lines);
  // Exactly as the file the LMS accepts: every value in quotes, no BOM, and no empty last line.
  return lines.map((line) => line.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
}
