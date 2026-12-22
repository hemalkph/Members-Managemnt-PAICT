"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { firstError, issueTransitionSchema, raiseIssueSchema, type RaiseIssueInput } from "@/lib/core/validation";

function revalidateIssues() {
  revalidatePath("/tasks");
  revalidatePath("/admin/tasks");
  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/papers", "layout");
}

/**
 * Raise a blocker on your task or paper stage, or (reviewers) tag a correction
 * on logged work. It goes to whoever gave the work, or to the editors' queue.
 * Nothing here changes a stage, a task's status or pay.
 */
export async function raiseIssueAction(input: RaiseIssueInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = raiseIssueSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("raise_work_issue", {
    p_target: v.target,
    p_id: v.id,
    p_kind: v.kind,
    p_category: v.category,
    p_note: v.note || null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidateIssues();
  return { ok: true, message: v.kind === "blocker" ? "Sent. They've been told you're blocked" : "Correction noted", data: { id: data } };
}

/** Acknowledge, resolve (with a note) or reopen. A stale version is refused, so two clicks count once. */
export async function transitionIssueAction(input: {
  id: string;
  version: number;
  next: "acknowledged" | "resolved" | "open";
  note: string;
}): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = issueTransitionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("transition_work_issue", {
    p_id: v.id,
    p_version: v.version,
    p_next: v.next,
    p_note: v.note || null,
  });
  // Also after a refusal, which often means the screen is old.
  revalidateIssues();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: v.next === "acknowledged" ? "Marked as seen" : v.next === "resolved" ? "Resolved" : "Reopened" };
}
