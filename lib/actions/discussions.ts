"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { firstError, replySchema, uuid, type ReplyInput } from "@/lib/core/validation";

export type ThreadComment = {
  id: string;
  parentId: string | null;
  authorId: string | null;
  author: string;
  body: string;
  createdAt: string;
  files: { id: string; name: string }[];
};
export type TaskThread = {
  comments: ThreadComment[];
  /** Who can be mentioned: the people on the task, not the caller. */
  people: { id: string; name: string }[];
  /** The caller's own files on the task, which a reply can point to. */
  myFiles: { id: string; name: string }[];
};

/** A task's thread, loaded when its row opens. The database checks the caller can see the task. */
export async function loadTaskThreadAction(taskId: string): Promise<ActionResult<TaskThread>> {
  if (!uuid.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const { data, error } = await ctx.supabase.rpc("task_thread", { p_task: taskId });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data as unknown as TaskThread };
}

/**
 * Post a reply on a task or a paper. Ordinary tasks keep their own thread; a
 * paper reply joins the paper's notes under the note it answers, on that note's stage.
 * The database checks the parent, the mentions and file ownership, and tells each person once.
 */
export async function postReplyAction(input: ReplyInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;

  if (v.kind === "task") {
    const { data, error } = await ctx.supabase.rpc("post_task_comment", {
      p_task: v.id,
      p_parent: v.parent_id,
      p_body: v.body,
      p_mentions: v.mentions,
      p_files: v.file_ids,
    });
    if (error) return { ok: false, error: friendlyDbError(error) };
    return { ok: true, message: "Sent", data: { id: data } };
  }

  if (!v.parent_id) return { ok: false, error: "Pick the note to reply to." };
  const { data, error } = await ctx.supabase
    .from("paper_notes")
    .insert({ paper_id: v.id, parent_id: v.parent_id, author_id: ctx.profile.id, body: v.body })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/papers/${v.id}`);
  return { ok: true, message: "Reply sent", data: { id: data.id } };
}
