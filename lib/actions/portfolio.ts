"use server";

import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import type { ActionResult } from "@/lib/core/action-result";
import { ATTACHMENTS_BUCKET } from "@/lib/core/storage";
import { idSchema } from "@/lib/core/validation";

/**
 * A short-lived link to a file of the member's own approved work, made only when they open it.
 * A file that was deleted, or can't be reached now, says so instead of failing.
 */
export async function openPortfolioFileAction(input: { id: string }): Promise<ActionResult<{ url: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This file is not available." };

  const { data: file } = await ctx.supabase
    .from("submission_attachments")
    .select("storage_path, submission:submissions!inner(user_id, status)")
    .eq("id", parsed.data.id)
    .eq("submission.user_id", ctx.profile.id)
    .eq("submission.status", "approved")
    .maybeSingle();
  if (!file) return { ok: false, error: "This file is not available to you." };

  const { data, error } = await ctx.supabase.storage.from(ATTACHMENTS_BUCKET).createSignedUrl(file.storage_path, 60);
  if (error || !data) return { ok: false, error: "This file was deleted or can't be opened right now." };
  return { ok: true, data: { url: data.signedUrl } };
}
