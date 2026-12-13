"use server";

import { revalidatePath } from "next/cache";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import {
  detailsImportSchema,
  examYearsSchema,
  firstError,
  studentDetailSchema,
  studentMergeSchema,
  uuid,
  type DetailsImportInput,
  type StudentDetailInput,
} from "@/lib/core/validation";
import { getStudentMatches, type StudentMatch } from "@/lib/marks/details-queries";
import type { ImportOutcome } from "@/lib/marks/details-import";
import { toPoints, type ProgressPoint } from "@/lib/marks/progress";
import { getSavedStudents } from "@/lib/marks/queries";
import type { GradeStep, StudentLite } from "@/lib/marks/types";
import type { Json } from "@/lib/supabase/database.types";

const operator = () => getActionContext({ page: "student_details", edit: true });
const revalidate = () => revalidatePath("/admin/student-details");

/**
 * Check or save part of the LMS list. Unchanged rows are left out of the answer. The page is not
 * refreshed here, because one upload calls this several times; the dialog refreshes once at the end.
 */
export async function importDetailsAction(input: DetailsImportInput): Promise<ActionResult<ImportOutcome[]>> {
  const ctx = await operator();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = detailsImportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("mark_students_import", {
    p_rows: parsed.data.rows as Json,
    p_save: parsed.data.save,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return {
    ok: true,
    data: data.flatMap((r) =>
      r.outcome === "same"
        ? []
        : [{ row_no: r.row_no, outcome: r.outcome, changes: r.changes as ImportOutcome["changes"] }],
    ),
  };
}

/** The saved students of these exam years, to compare names with the new ones in a file. */
export async function getSavedStudentsAction(years: number[]): Promise<ActionResult<StudentLite[]>> {
  const ctx = await operator();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = examYearsSchema.safeParse(years);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    return { ok: true, data: await getSavedStudents(ctx.supabase, parsed.data) };
  } catch {
    return { ok: false, error: "The saved names could not be read. Try again." };
  }
}

export async function saveStudentAction(input: StudentDetailInput): Promise<ActionResult> {
  const ctx = await operator();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = studentDetailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const s = parsed.data;
  const { error } = await ctx.supabase.rpc("mark_student_save", {
    p_id: s.id,
    p_no: s.no,
    p_name: s.name,
    p_email: s.email,
    p_year: s.year,
    p_district: s.district,
    p_centre: s.centre_id,
    p_seen: s.seen,
  });
  // Also after a refusal, which often means the list on screen is old.
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: s.id ? "Student saved" : "Student added" };
}

/** Join two entries of one student: `into` stays, `from` goes. */
export async function mergeStudentsAction(input: { from: string; into: string }): Promise<ActionResult> {
  const ctx = await operator();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = studentMergeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("mark_student_merge", {
    p_from: parsed.data.from,
    p_into: parsed.data.into,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: "Students merged" };
}

export async function findMatchesAction(studentId: string): Promise<ActionResult<StudentMatch[]>> {
  const ctx = await operator();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(studentId);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    return { ok: true, data: await getStudentMatches(ctx.supabase, parsed.data) };
  } catch {
    return { ok: false, error: "The list could not be searched. Try again." };
  }
}

/** The final marks of one student across the exams, for everyone who can open the student list. */
export async function getProgressAction(studentId: string): Promise<ActionResult<ProgressPoint[]>> {
  const ctx = await getActionContext({ page: "student_details" });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(studentId);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("mark_student_progress", { p_student: parsed.data });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: toPoints(data.map((r) => ({ ...r, grades: r.grades as GradeStep[] }))) };
}
