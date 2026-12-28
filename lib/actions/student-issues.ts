"use server";

import { z } from "zod";
import { NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import {
  firstError,
  issueAddSchema,
  issueCellSchema,
  issueEditSchema,
  issueEntrySchema,
  issueImportSchema,
  issueNoteSchema,
  issueUndoSchema,
  uuid,
  type IssueAddInput,
  type IssueCellInput,
  type IssueEditInput,
  type IssueImportInput,
} from "@/lib/core/validation";
import { issuesContext } from "@/lib/issues/access";
import type { CellAnswer, ImportAnswer } from "@/lib/issues/types";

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

/** The answer is the ticket number. */
export async function addIssueAction(input: IssueAddInput) {
  return run(issueAddSchema, input, (db, v) =>
    db.rpc("student_issue_new", {
      p_id: v.id,
      p_year: v.year,
      p_name: v.name,
      p_phone: v.phone,
      p_student_no: v.student_no,
      p_kind: v.kind,
      p_details: v.details,
      p_for: v.for,
    }),
  );
}

/** Not saved means somebody else changed this cell a moment before; the answer says what is there now. */
export async function setIssueCellAction(input: IssueCellInput): Promise<ActionResult<CellAnswer>> {
  const res = await run(issueCellSchema, input, (db, v) =>
    db.rpc("student_issue_set", { p_id: v.id, p_field: v.field, p_from: v.from, p_to: v.to }),
  );
  return res.ok ? { ok: true, data: res.data as CellAnswer } : res;
}

export async function noteIssueAction(input: { id: string; body: string; request: string }) {
  return run(issueNoteSchema, input, (db, v) =>
    db.rpc("student_issue_note", { p_id: v.id, p_body: v.body, p_request: v.request }),
  );
}

export async function editIssueEntryAction(input: { entry: number; body: string }) {
  return run(issueEntrySchema, input, (db, v) => db.rpc("student_issue_entry_edit", { p_entry: v.entry, p_body: v.body }));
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
      p_tutes: [],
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

export async function addIssueMemberAction(user: string) {
  return run(uuid, user, (db, v) => db.rpc("student_issues_member_save", { p_user: v, p_job: "whatsapp" }));
}

export async function switchHelpFormAction(open: boolean) {
  return run(z.boolean(), open, (db, v) => db.rpc("student_help_switch", { p_open: v }));
}

/** The answer is the reports that went: one that somebody has started on stays. */
export async function removeReportsAction(input: { ids: string[] }) {
  return run(issueUndoSchema, input, (db, v) => db.rpc("student_help_remove", { p_ids: v.ids }));
}

export async function blockSenderAction(input: { id: string; on: boolean }) {
  return run(z.object({ id: uuid, on: z.boolean() }), input, (db, v) => db.rpc("student_help_block", { p_id: v.id, p_on: v.on }));
}

/** The answer is how many of their issues wait for anyone again. */
export async function removeIssueMemberAction(user: string) {
  return run(uuid, user, (db, v) => db.rpc("student_issues_member_remove", { p_user: v }));
}

export async function importIssuesAction(input: IssueImportInput): Promise<ActionResult<ImportAnswer>> {
  const res = await run(issueImportSchema, input, (db, v) =>
    db.rpc("student_issues_import", { p_rows: v.rows, p_people: v.people }),
  );
  return res.ok ? { ok: true, data: res.data as ImportAnswer } : res;
}
