"use server";

import { z } from "zod";
import { NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import {
  firstError,
  issueAddSchema,
  issueEditSchema,
  issueEntrySchema,
  issueImportSchema,
  issueLaterSchema,
  issueMemberSchema,
  issueNoteSchema,
  issuePassSchema,
  issueReopenSchema,
  issueSolveSchema,
  issueUndoSchema,
  uuid,
  type IssueAddInput,
  type IssueEditInput,
  type IssueImportInput,
  type IssueSolveInput,
} from "@/lib/core/validation";
import { issuesContext } from "@/lib/issues/access";
import type { IssueJob, SolveOutcome } from "@/lib/issues/types";

// Nothing here revalidates: the page shows each change at once and calls router.refresh() itself
// (components/issues/use-issues.ts). The database checks who may do what, on every call.

type Ctx = NonNullable<Awaited<ReturnType<typeof issuesContext>>>;
type Reply<T> = PromiseLike<{ data: T; error: { code?: string; message?: string } | null }>;

/** Checks the person and the input, runs one database function and hands its answer back. */
async function run<S extends z.ZodType, T>(
  schema: S,
  input: z.input<S>,
  call: (supabase: Ctx["supabase"], v: z.output<S>) => Reply<T>,
): Promise<ActionResult<T>> {
  const ctx = await issuesContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await call(ctx.supabase, parsed.data);
  return error ? { ok: false, error: friendlyDbError(error) } : { ok: true, data };
}

export async function addIssueAction(input: IssueAddInput) {
  return run(issueAddSchema, input, (db, v) =>
    db.rpc("student_issue_add", {
      p_id: v.id,
      p_name: v.name,
      p_phone: v.phone,
      p_student_no: v.student_no,
      p_year: v.year,
      p_kind: v.kind,
      p_details: v.details,
      p_tutes: v.tutes,
      p_for: v.for,
    }),
  );
}

/** The answer is who has the issue now: me, or the person who was a moment faster. */
export async function takeIssueAction(id: string) {
  return run(uuid, id, (db, v) => db.rpc("student_issue_take", { p_id: v }));
}

export async function passIssueAction(input: { id: string; to: string | null }) {
  return run(issuePassSchema, input, (db, v) => db.rpc("student_issue_pass", { p_id: v.id, p_to: v.to }));
}

export async function noteIssueAction(input: { id: string; body: string; request: string }) {
  return run(issueNoteSchema, input, (db, v) =>
    db.rpc("student_issue_note", { p_id: v.id, p_body: v.body, p_request: v.request }),
  );
}

export async function editIssueEntryAction(input: { entry: number; body: string }) {
  return run(issueEntrySchema, input, (db, v) => db.rpc("student_issue_entry_edit", { p_entry: v.entry, p_body: v.body }));
}

export async function laterIssueAction(input: { id: string; until: string | null; body: string }) {
  return run(issueLaterSchema, input, (db, v) =>
    db.rpc("student_issue_later", { p_id: v.id, p_until: v.until, p_body: v.body }),
  );
}

export async function solveIssuesAction(input: IssueSolveInput): Promise<ActionResult<{ id: string; outcome: SolveOutcome }[] | null>> {
  return run(issueSolveSchema, input, (db, v) =>
    db.rpc("student_issue_solve", { p_ids: v.ids, p_tutes: v.tutes, p_body: v.body, p_waybill: v.waybill }),
  );
}

export async function reopenIssueAction(input: { id: string; body: string }) {
  return run(issueReopenSchema, input, (db, v) => db.rpc("student_issue_reopen", { p_id: v.id, p_body: v.body }));
}

export async function editIssueAction(input: IssueEditInput) {
  return run(issueEditSchema, input, (db, v) =>
    db.rpc("student_issue_edit", {
      p_id: v.id,
      p_name: v.name,
      p_phone: v.phone,
      p_year: v.year,
      p_kind: v.kind,
      p_details: v.details,
      p_tutes: v.tutes,
    }),
  );
}

export async function removeIssueAction(id: string) {
  return run(uuid, id, (db, v) => db.rpc("student_issue_remove", { p_id: v }));
}

/** The answer is how many issues went back. */
export async function undoIssuesAction(input: { ids: string[] }) {
  return run(issueUndoSchema, input, (db, v) => db.rpc("student_issues_undo", { p_ids: v.ids }));
}

// The team and the Excel sheet: the database lets only main admins do these.

export async function saveIssueMemberAction(input: { user: string; job: IssueJob }) {
  return run(issueMemberSchema, input, (db, v) => db.rpc("student_issues_member_save", { p_user: v.user, p_job: v.job }));
}

/** The answer is how many of their issues wait for anyone again. */
export async function removeIssueMemberAction(user: string) {
  return run(uuid, user, (db, v) => db.rpc("student_issues_member_remove", { p_user: v }));
}

export async function importIssuesAction(
  input: IssueImportInput,
): Promise<ActionResult<{ added: number; updated: number; same: number }>> {
  const res = await run(issueImportSchema, input, (db, v) =>
    db.rpc("student_issues_import", { p_rows: v.rows, p_people: v.people }),
  );
  return res.ok ? { ok: true, data: res.data as { added: number; updated: number; same: number } } : res;
}
