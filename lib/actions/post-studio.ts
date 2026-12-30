"use server";

// The Label studio's saved sets. Only people who can edit Speed Post: a set holds names and addresses.

import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError, uuid } from "@/lib/core/validation";
import { labelDocSchema, type LabelSet, type LabelSetSummary } from "@/lib/post/label-set";
import { getPostLabelSet, getPostLabelSets } from "@/lib/post/queries";

const editor = () => getActionContext({ page: "post", edit: true });

const setSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1, "Give these labels a name.").max(80),
  doc: labelDocSchema,
  /** The revision the person has open, 0 for a new set. */
  rev: z.number().int().min(0),
});

export async function savePostLabelSetAction(input: z.input<typeof setSchema>): Promise<ActionResult<{ rev: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = setSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { id, name, doc, rev } = parsed.data;
  const { data, error } = await ctx.supabase.rpc("post_label_set_save", { p_id: id, p_name: name, p_doc: doc, p_rev: rev });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: { rev: data } };
}

// Both are read when a screen opens and not by the page, because the browser keeps a page for 30 seconds and an
// older copy of a set could not be saved.

export async function listPostLabelSetsAction(): Promise<ActionResult<LabelSetSummary[]>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  try {
    return { ok: true, data: await getPostLabelSets(ctx.supabase) };
  } catch {
    return { ok: false, error: "The saved labels could not load. Try again." };
  }
}

/** One saved set with its students. */
export async function loadPostLabelSetAction(id: string): Promise<ActionResult<LabelSet>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Choose the labels again." };
  try {
    const set = await getPostLabelSet(ctx.supabase, id);
    return set ? { ok: true, data: set } : { ok: false, error: "These labels were deleted." };
  } catch {
    return { ok: false, error: "The labels could not load. Try again." };
  }
}

export async function deletePostLabelSetAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Choose the labels again." };
  const { error } = await ctx.supabase.rpc("post_label_set_delete", { p_id: id });
  return error ? { ok: false, error: friendlyDbError(error) } : { ok: true };
}
