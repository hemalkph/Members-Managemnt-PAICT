"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import {
  addMarkStudentSchema,
  addSheetsSchema,
  assignSchema,
  exportMarksSchema,
  fileStudentsSchema,
  firstError,
  lockExamSchema,
  markCheckSchema,
  markFixSchema,
  openExamSchema,
  paperCountSchema,
  setHallsSchema,
  setSheetsSchema,
  shareSchema,
  takeOffSchema,
  uuid,
  type OpenExamInput,
} from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";
import type { Check } from "@/lib/marks/check";
import { inChunks } from "@/lib/marks/details-import";
import { detailsSearch } from "@/lib/marks/details-filters";
import { toStudent } from "@/lib/marks/queries";
import type { EntryStatus, StudentLite } from "@/lib/marks/types";
import { allRows } from "@/lib/supabase/all-rows";
import type { Json } from "@/lib/supabase/database.types";

// Marks are saved by /api/marks/save. Only opening, locking and removing an exam, and giving halls, refresh the page: the desk keeps its own rows
// and gets every change through its 15 second update, so a refresh would only interrupt typing.

type Context = NonNullable<Awaited<ReturnType<typeof deskContext>>>;
type DbError = { code?: string; message?: string };

async function run<S extends z.ZodType, T = undefined>(
  need: "enter" | "operate",
  schema: S,
  input: z.input<S>,
  work: (ctx: Context, data: z.output<S>) => PromiseLike<{ data: T; error: DbError | null }>,
): Promise<ActionResult<T>> {
  const ctx = await deskContext(need);
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await work(ctx, parsed.data);
  return error ? { ok: false, error: friendlyDbError(error) } : { ok: true, data };
}

/** Open an exam for marking, or change its pass mark, grades and full marks. */
export async function openExamAction(input: OpenExamInput): Promise<ActionResult> {
  const res = await run("operate", openExamSchema, input, async ({ supabase }, e) => {
    const { error } = await supabase.rpc("mark_exam_open", {
      p_exam: e.examId,
      p_pass: e.passPercent,
      p_grades: e.grades,
      p_parts: e.parts,
    });
    return { data: undefined, error };
  });
  if (res.ok) revalidatePath("/admin/marks");
  return res;
}

export async function lockExamAction(input: { examId: string; locked: boolean }): Promise<ActionResult> {
  const res = await run("operate", lockExamSchema, input, async ({ supabase }, e) => {
    const { error } = await supabase.rpc("mark_exam_lock", { p_exam: e.examId, p_locked: e.locked });
    return { data: undefined, error };
  });
  if (res.ok) revalidatePath("/admin/marks");
  return res;
}

/** Take an exam with no marks off the desk, so it can be set up again. */
export async function removeExamAction(examId: string): Promise<ActionResult> {
  const res = await run("operate", uuid, examId, async ({ supabase }, id) => {
    const { error } = await supabase.rpc("mark_exam_remove", { p_exam: id });
    return { data: undefined, error };
  });
  if (res.ok) revalidatePath("/admin/marks");
  return res;
}

/** Choose the halls one member marks. Gives how many waiting papers they still have in other halls. */
export async function setHallsAction(input: z.input<typeof setHallsSchema>): Promise<ActionResult<number | null>> {
  const res = await run("operate", setHallsSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_halls_set", { p_user: e.userId, p_centres: e.centreIds }),
  );
  if (res.ok) revalidatePath("/admin/marks");
  return res;
}

/** Let every Operator make members markers. The database allows only a main admin. */
export async function setOperatorsAddAction(on: boolean): Promise<ActionResult> {
  const res = await run("operate", z.boolean(), on, async ({ supabase }, p_on) => {
    const { error } = await supabase.rpc("mark_operators_add_set", { p_on });
    return { data: undefined, error };
  });
  if (res.ok) revalidatePath("/admin/marks");
  return res;
}

/** Put saved students on the exam, a marker only in their own halls. Gives how many were not on it yet. */
export async function addSheetsAction(input: z.input<typeof addSheetsSchema>): Promise<ActionResult<number | null>> {
  return run("enter", addSheetsSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_sheets_add", { p_exam: e.examId, p_students: e.students, p_centre: e.centreId }),
  );
}

/** Take students off the exam. Whoever has a mark or Did not write stays. Gives how many are off. */
export async function takeOffAction(input: z.input<typeof takeOffSchema>): Promise<ActionResult<number | null>> {
  return run("operate", takeOffSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_sheets_take_off", { p_exam: e.examId, p_students: e.students }),
  );
}

/** A student with a paper who is not in the list. Gives the new student, or the one who already has the ID. */
export async function addStudentAction(
  input: z.input<typeof addMarkStudentSchema>,
): Promise<ActionResult<StudentLite | null>> {
  return run("enter", addMarkStudentSchema, input, async ({ supabase }, s) => {
    const added = await supabase.rpc("mark_student_add", {
      p_exam: s.examId,
      p_name: s.name,
      p_no: s.no,
      p_centre: s.centreId,
    });
    if (added.error) return { data: null, error: added.error };
    const { data, error } = await supabase
      .from("mark_students")
      .select("id, student_no, full_name, district, exam_year, centre_id, to_check")
      .eq("id", added.data)
      .single();
    return { data: data && toStudent(data), error };
  });
}

/** Set the hall or the remark of one or more students. */
export async function setSheetsAction(input: z.input<typeof setSheetsSchema>): Promise<ActionResult<number | null>> {
  return run("enter", setSheetsSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_sheet_set", {
      p_exam: e.examId,
      p_rows: e.rows.map((r) => ({
        student_id: r.studentId,
        ...(r.centreId !== undefined && { centre_id: r.centreId }),
        ...(r.remarks !== undefined && { remarks: r.remarks }),
      })) as Json,
    }),
  );
}

/** Take a student with no marks off the exam. */
export async function removeSheetAction(sheetId: string): Promise<ActionResult> {
  return run("enter", uuid, sheetId, async ({ supabase }, id) => {
    const { error } = await supabase.rpc("mark_sheet_remove", { p_sheet: id });
    return { data: undefined, error };
  });
}

/** The students a marks file names by email, or by an ID that is not in this year's list. */
export async function fileStudentsAction(
  input: z.input<typeof fileStudentsSchema>,
): Promise<ActionResult<{ students: StudentLite[]; emails: { email: string; id: string }[] }>> {
  return run("operate", fileStudentsSchema, input, async ({ supabase }, { emails, nos }) => {
    const students = "id, student_no, full_name, district, exam_year, centre_id, to_check" as const;
    const [byEmail, byNo] = await Promise.all([
      Promise.all(
        inChunks(emails, 50).map((list) =>
          supabase.from("mark_student_contacts").select(`email, student:mark_students!inner(${students})`).in("email", list),
        ),
      ),
      Promise.all(inChunks(nos, 100).map((list) => supabase.from("mark_students").select(students).in("student_no", list))),
    ]);
    const error = [...byEmail, ...byNo].find((r) => r.error)?.error ?? null;
    const contacts = byEmail.flatMap((r) => r.data ?? []);
    const found = [...contacts.map((c) => c.student), ...byNo.flatMap((r) => r.data ?? [])].map(toStudent);
    return {
      data: {
        students: [...new Map(found.map((s) => [s.id, s])).values()],
        emails: contacts.map((c) => ({ email: c.email, id: c.student.id })),
      },
      error,
    };
  });
}

/** Writes the export in the activity log, and gives the emails of its students when the file has them. */
export async function exportMarksAction(
  input: z.input<typeof exportMarksSchema>,
): Promise<ActionResult<{ id: string; email: string; form?: true }[]>> {
  return run("operate", exportMarksSchema, input, async ({ supabase }, e) => {
    const chunks = e.emails ? inChunks(e.students, 100) : []; // ids in one web address
    const [found, forms] = await Promise.all([
      Promise.all(chunks.map((ids) => supabase.from("mark_student_contacts").select("student_id, email").in("student_id", ids))),
      // The emails typed in the Google Forms, kept apart from the LMS email.
      e.emails ? supabase.rpc("mark_form_emails", { p_exam: e.examId, p_students: e.students }) : { data: [], error: null },
    ]);
    const failed = found.find((r) => r.error) ?? (forms.error ? forms : undefined);
    if (failed) return { data: [], error: failed.error };
    const { error } = await supabase.rpc("mark_exported", {
      p_exam: e.examId,
      p_kind: e.kind,
      p_students: e.students.length,
      p_emails: e.emails,
    });
    return {
      data: [
        ...found.flatMap((r) => r.data ?? []).map((c) => ({ id: c.student_id, email: c.email })),
        ...(forms.data ?? []).map((c) => ({ id: c.student_id, email: c.email, form: true as const })),
      ],
      error,
    };
  });
}

/** Give waiting papers to a marker, or take them back with userId null. Gives how many changed hands. */
export async function assignAction(input: z.input<typeof assignSchema>): Promise<ActionResult<number | null>> {
  return run("operate", assignSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_assign", { p_exam: e.examId, p_parts: e.parts, p_students: e.students, p_user: e.userId }),
  );
}

export type ShareOut = { user_id: string; given: number; students: string[] }[];

export async function shareAction(input: z.input<typeof shareSchema>): Promise<ActionResult<ShareOut | null>> {
  return run("operate", shareSchema, input, ({ supabase }, e) =>
    supabase.rpc("mark_share", {
      p_exam: e.examId,
      p_parts: e.parts,
      p_users: e.users,
      p_centre: e.centreId,
      p_counts: e.counts,
    }),
  );
}

/** How many papers arrived from a hall. null forgets the number. */
export async function setCountAction(input: z.input<typeof paperCountSchema>): Promise<ActionResult> {
  return run("operate", paperCountSchema, input, async ({ supabase }, e) => {
    const { error } = await supabase.rpc("mark_count_set", {
      p_exam: e.examId,
      p_centre: e.centreId,
      p_part: e.partId,
      p_received: e.received,
    });
    return { data: undefined, error };
  });
}

/** Students of any exam year, for a paper whose student is not in this year's list. */
export async function findStudentsAction(q: string): Promise<ActionResult<StudentLite[]>> {
  const ctx = await deskContext("enter");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const search = detailsSearch(String(q).slice(0, 100));
  // Emails are private, so a marker cannot search by them.
  if (!search || "email" in search) return { ok: true, data: [] };
  let list = ctx.supabase
    .from("mark_students")
    .select("id, student_no, full_name, district, exam_year, centre_id, to_check");
  list = "or" in search ? list.or(search.or) : list.ilike("full_name", search.name);
  const { data, error } = await list.order("exam_year", { ascending: false }).order("name_key").limit(8);
  return error ? { ok: false, error: friendlyDbError(error) } : { ok: true, data: data.map(toStudent) };
}

export type MarkChange = {
  id: number;
  partId: string;
  from: { status: EntryStatus; marks: number | null };
  to: { status: EntryStatus; marks: number | null };
  by: string | null;
  at: string;
};

/** Every change of one student's marks, newest first. */
export async function getHistoryAction(sheetId: string): Promise<ActionResult<MarkChange[]>> {
  const ctx = await deskContext("view");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!uuid.safeParse(sheetId).success) return { ok: false, error: "Choose a student" };
  const { data, error } = await ctx.supabase
    .from("mark_entry_log")
    .select("id, part_id, old_status, old_marks, new_status, new_marks, changed_by, changed_at")
    .eq("sheet_id", sheetId)
    .order("id", { ascending: false })
    .limit(200);
  if (error) return { ok: false, error: friendlyDbError(error) };
  return {
    ok: true,
    data: data.map((c) => ({
      id: c.id,
      partId: c.part_id,
      from: { status: c.old_status, marks: c.old_marks },
      to: { status: c.new_status, marks: c.new_marks },
      by: c.changed_by,
      at: c.changed_at,
    })),
  };
}

/** The second checks of one exam. */
export async function getChecksAction(examId: string): Promise<ActionResult<Check[]>> {
  return run("operate", uuid, examId, async ({ supabase }, id) => {
    try {
      const rows = await allRows((from, to) =>
        supabase
          .from("mark_checks")
          .select(
            "sheet_id, part_id, entry_version, saved_marks, check_marks, corrected, marked_by, sheet:mark_sheets!inner(exam_id)",
          )
          .eq("sheet.exam_id", id)
          .order("sheet_id")
          .order("part_id")
          .range(from, to),
      );
      const data = rows.map((c) => ({
        sheetId: c.sheet_id,
        partId: c.part_id,
        version: c.entry_version,
        saved: c.saved_marks,
        typed: c.check_marks,
        corrected: c.corrected,
        markedBy: c.marked_by,
      }));
      return { data, error: null };
    } catch (err) {
      return { data: [], error: { message: (err as Error).message } };
    }
  });
}

/** Compare the mark read from a paper with the saved one. The saved mark is only told afterwards. */
export async function checkMarkAction(
  input: z.input<typeof markCheckSchema>,
): Promise<ActionResult<{ agrees: boolean; saved_marks: number; version: number } | null>> {
  return run("operate", markCheckSchema, input, async ({ supabase }, c) => {
    const { data, error } = await supabase.rpc("mark_check_save", {
      p_sheet: c.sheetId,
      p_part: c.partId,
      p_marks: c.marks,
    });
    return { data: data?.[0] ?? null, error };
  });
}

/** Save the mark of your own check. The paper stays with its marker. Gives the new version of the mark. */
export async function fixMarkAction(input: z.input<typeof markFixSchema>): Promise<ActionResult<number | null>> {
  return run("operate", markFixSchema, input, ({ supabase }, c) =>
    supabase.rpc("mark_check_fix", { p_sheet: c.sheetId, p_part: c.partId }),
  );
}
