// The marks on screen: what the database has, with the marks typed here laid over it. A row keeps
// its identity unless it changed, so typing draws one row and not four hundred.

import { pendingOf, type Edit, type Outbox } from "@/lib/marks/outbox";
import {
  entryOf,
  partKind,
  type Entry,
  type EntryStatus,
  type ExamConfig,
  type GradeStep,
  type PaperCount,
  type SaveResult,
  type SheetRow,
  type StudentLite,
} from "@/lib/marks/types";

/** The answer of mark_changes(). */
export type Changes = {
  now: string;
  state: "open" | "locked";
  pass_percent: number;
  grades: GradeStep[];
  parts: { id: string; name: string; max: number }[] | null;
  sheets: { id: string; student_id: string; centre_id: string | null; remarks: string; added_by: string | null }[];
  entries: {
    sheet_id: string;
    part_id: string;
    status: EntryStatus;
    marks: number | null;
    version: number;
    assigned_to: string | null;
    assigned_by: string | null;
    assigned_at: string | null;
    marked_by: string | null;
    marked_at: string | null;
  }[];
  counts: { centre_id: string; part_id: string; received: number }[];
  sheets_key: string;
};

export type Students = ReadonlyMap<string, StudentLite>;

const toEntry = (e: Changes["entries"][number]): Entry => ({
  partId: e.part_id,
  status: e.status,
  marks: e.marks,
  version: e.version,
  assignedTo: e.assigned_to,
  assignedBy: e.assigned_by,
  assignedAt: e.assigned_at,
  markedBy: e.marked_by,
  markedAt: e.marked_at,
});

export const toCounts = (c: Changes): PaperCount[] =>
  c.counts.map((x) => ({ centreId: x.centre_id, partId: x.part_id, received: x.received }));

export const toConfig = (c: Changes): Pick<ExamConfig, "parts" | "passPercent" | "grades" | "state"> => ({
  parts: (c.parts ?? []).map((p) => ({ ...p, kind: partKind(p.name) })),
  passPercent: c.pass_percent,
  grades: c.grades,
  state: c.state,
});

export function toRows(c: Changes, students: Students): SheetRow[] {
  const entries = new Map<string, Record<string, Entry>>();
  for (const e of c.entries) entries.set(e.sheet_id, { ...entries.get(e.sheet_id), [e.part_id]: toEntry(e) });
  return c.sheets.flatMap((s) => {
    const student = students.get(s.student_id);
    if (!student) return [];
    return { student, sheetId: s.id, centreId: s.centre_id, remarks: s.remarks, addedBy: s.added_by, entries: entries.get(s.id) ?? {} };
  });
}

/** Change some rows and leave the others, and the list itself when nothing changed, as they are. */
function changeRows(rows: SheetRow[], change: (row: SheetRow) => SheetRow): SheetRow[] {
  const next = rows.map(change);
  return next.some((r, i) => r !== rows[i]) ? next : rows;
}

/** A student who is not on the exam yet. */
export const newRow = (student: StudentLite, centreId: string | null = null): SheetRow => ({
  student,
  sheetId: null,
  centreId,
  remarks: "",
  addedBy: null,
  entries: {},
});

// The same row with the same unsent marks gives the same object.
const shownRows = new WeakMap<SheetRow, { edits: Edit[]; shown: SheetRow }>();

function withEdits(row: SheetRow, edits: Edit[]): SheetRow {
  const known = shownRows.get(row);
  if (known && known.edits.length === edits.length && known.edits.every((e, i) => e === edits[i])) return known.shown;
  const entries = { ...row.entries };
  for (const e of edits) entries[e.partId] = { ...entryOf(row, e.partId), status: e.status, marks: e.marks };
  const shown = { ...row, entries };
  shownRows.set(row, { edits, shown });
  return shown;
}

export function overlayRows(rows: SheetRow[], box: Outbox, students: Students): SheetRow[] {
  const edits = new Map<string, Edit[]>();
  for (const key of new Set([box.waiting, box.sending, box.clashes, box.refused].flatMap((p) => Object.keys(p)))) {
    const [studentId, partId] = key.split(":");
    const edit = pendingOf(box, studentId, partId);
    if (edit) edits.set(studentId, [...(edits.get(studentId) ?? []), edit]);
  }
  if (!edits.size) return rows;
  const shown = rows.map((r) => {
    const mine = edits.get(r.student.id);
    edits.delete(r.student.id);
    return mine ? withEdits(r, mine) : r;
  });
  for (const [studentId, mine] of edits) {
    const student = students.get(studentId);
    if (student) shown.push(withEdits(newRow(student, mine[0].centreId), mine));
  }
  return shown;
}

/** Put the answers of a save into the rows. `sent` is what was asked, for the hall of a new student. */
export function applyResults(rows: SheetRow[], results: SaveResult[], sent: Edit[], me: string, students: Students): SheetRow[] {
  const byStudent = new Map<string, SaveResult[]>();
  for (const r of results)
    if (r.result !== "refused") byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]);

  const put = (row: SheetRow): SheetRow => {
    const answers = byStudent.get(row.student.id);
    if (!answers) return row;
    byStudent.delete(row.student.id);
    const entries = { ...row.entries };
    for (const a of answers) {
      const old = entryOf(row, a.partId);
      const mine = a.result === "saved" && a.version !== old.version;
      const free = a.status === "waiting" && !old.assignedBy ? null : old.assignedTo;
      entries[a.partId] = {
        ...old,
        status: a.status,
        marks: a.marks,
        version: a.version,
        ...(mine && {
          assignedTo: a.status === "marked" ? (old.assignedTo ?? me) : free,
          markedBy: a.status === "waiting" ? null : me,
          markedAt: a.status === "waiting" ? null : new Date().toISOString(),
        }),
      };
    }
    const centre = sent.find((e) => e.studentId === row.student.id)?.centreId ?? null;
    return { ...row, sheetId: answers[0].sheetId ?? row.sheetId, centreId: row.centreId ?? centre, entries };
  };
  const next = changeRows(rows, put);
  const added = [...byStudent.keys()].flatMap((id) => {
    const student = students.get(id);
    return student ? put({ ...newRow(student, null), addedBy: me }) : [];
  });
  return added.length ? [...next, ...added] : next;
}

/** An answer can be older than a save that has finished since, so a mark never goes back a version. */
const newest = (old: Entry | undefined, next: Entry): Entry => (old && old.version > next.version ? old : next);

const sameEntry = (a: Entry | undefined, b: Entry) =>
  Boolean(a) && (Object.keys(b) as (keyof Entry)[]).every((k) => a![k] === b[k]);

export function applyChanges(rows: SheetRow[], c: Changes): SheetRow[] {
  if (!c.entries.length && !c.sheets.length) return rows;
  const sheets = new Map(c.sheets.map((s) => [s.id, s]));
  const entries = new Map<string, Entry[]>();
  for (const e of c.entries) entries.set(e.sheet_id, [...(entries.get(e.sheet_id) ?? []), toEntry(e)]);
  return changeRows(rows, (row) => {
    const sheet = row.sheetId ? sheets.get(row.sheetId) : undefined;
    const fresh = (row.sheetId ? (entries.get(row.sheetId) ?? []) : [])
      .map((e) => newest(row.entries[e.partId], e))
      .filter((e) => !sameEntry(row.entries[e.partId], e));
    const moved = sheet && (sheet.centre_id !== row.centreId || sheet.remarks !== row.remarks);
    if (!fresh.length && !moved) return row;
    return {
      ...row,
      ...(sheet && { centreId: sheet.centre_id, remarks: sheet.remarks }),
      entries: { ...row.entries, ...Object.fromEntries(fresh.map((e) => [e.partId, e])) },
    };
  });
}

/** After students were added, taken off or merged: the new list, without losing a mark saved meanwhile. */
export function mergeRows(rows: SheetRow[], fresh: SheetRow[]): SheetRow[] {
  const old = new Map(rows.map((r) => [r.sheetId, r]));
  return fresh.map((row) => {
    const before = old.get(row.sheetId);
    if (!before) return row;
    const entries = { ...row.entries };
    for (const e of Object.values(before.entries)) entries[e.partId] = newest(e, entries[e.partId] ?? { ...e, version: -1 });
    return { ...row, entries };
  });
}
