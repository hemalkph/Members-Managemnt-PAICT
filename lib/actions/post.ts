"use server";

import { revalidatePath } from "next/cache";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { monthKeyToDate } from "@/lib/core/month";
import {
  firstError,
  idSchema,
  monthKey,
  postApplySchema,
  postCardSchema,
  postChoicesSchema,
  postOneOffSchema,
  postDraftRowSchema,
  postHandoverSchema,
  postLabelCorrectSchema,
  postLabelJobSchema,
  postLabelLayoutSchema,
  postLabelsOnSchema,
  postSenderSchema,
  postParcelStatusSchema,
  postReleaseSchema,
  postRoundAssignSchema,
  postRowsPickSchema,
  postSetSchema,
  postSpecialsSchema,
  postStageSchema,
  postTightFitSchema,
  postTrackingSchema,
  postTrayClaimSchema,
  postTrayPackSchema,
  postTrayUndoSchema,
  uuid,
  type PostApplyInput,
  type PostCardInput,
  type PostChoicesInput,
  type PostOneOffInput,
  type PostDraftRowInput,
  type PostHandoverInput,
  type PostLabelCorrectInput,
  type PostLabelJobInput,
  type PostLabelsOnInput,
  type PostSenderInput,
  type PostParcelStatusInput,
  type PostReleaseInput,
  type PostRoundAssignInput,
  type PostRowsPickInput,
  type PostSetInput,
  type PostSpecialsInput,
  type PostStageInput,
  type PostTrackingInput,
  type PostTrayClaimInput,
  type PostTrayPackInput,
  type PostTrayUndoInput,
} from "@/lib/core/validation";
import { applyUpload, reviewUpload, type ApplyResult, type UploadDiff } from "@/lib/post/drafts";
import { previewPost } from "@/lib/post/contents";
import {
  getPackingSummary,
  getPostDraftLabels,
  getPostLabelFits,
  getPostLabelLayouts,
  getPostOverview,
  getPostRoundLabels,
  getPostRows,
  getPostSender,
  type PackingSummary,
  type PostDraftLabel,
  type PostDraftRow,
  type PostLabelLayout,
  type PostRoundLabels,
  type PostSender,
  type TrayState,
} from "@/lib/post/queries";
import { writeRoster } from "@/lib/post/roster";
import type { Database, PostParcelStatus } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const editor = () => getActionContext({ page: "post", edit: true });
const packer = () =>
  getActionContext({
    anyPage: [
      { page: "post", edit: true },
      { page: "post_pack", edit: true },
    ],
  });
const labeler = () =>
  getActionContext({
    anyPage: [
      { page: "post", edit: true },
      { page: "post_label", edit: true },
    ],
  });

/**
 * Only for actions whose screen does not call router.refresh() itself (tray packing, and actions that
 * move to a new page). Doing both renders the whole page twice.
 */
function revalidate() {
  revalidatePath("/admin/post", "layout");
  revalidatePath("/admin/tutes");
}

const done = (error: { code?: string; message?: string } | null, message: string): ActionResult => {
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message };
};

export async function setTrackingAction(input: PostTrackingInput): Promise<ActionResult> {
  const ctx = await labeler();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postTrackingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_parcel_set_tracking", {
    p_parcel: parsed.data.id,
    p_tracking: parsed.data.tracking,
  });
  return done(error, parsed.data.tracking ? "Tracking number saved" : "Tracking number removed");
}

export async function voidParcelAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_parcel_void", { p_parcel: parsed.data.id });
  return done(error, "Parcel taken out of the round");
}

export async function cancelRoundAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_round_cancel", { p_round: parsed.data.id });
  return done(error, "Round cancelled");
}

/** Brings a cancelled round back as it was. */
export async function undoCancelRoundAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_round_cancel_undo", { p_round: parsed.data.id });
  return done(error, "The round is back");
}

export async function handOverRoundAction(input: PostHandoverInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postHandoverSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data: n, error } = await ctx.supabase.rpc("post_round_handover", {
    p_round: parsed.data.id,
    p_receipt_total: parsed.data.receipt_total,
  });
  return done(error, n ? `${n} parcels handed over` : "Already handed over");
}

/** Take the stamp back: the same person, within ten minutes, before any number is added. */
export async function undoHandOverAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_round_handover_undo", { p_round: parsed.data.id });
  return done(error, "The stamp is taken back");
}

export async function setParcelStatusAction(input: PostParcelStatusInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postParcelStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_parcel_set_status", {
    p_parcel: parsed.data.id,
    p_status: parsed.data.status,
    p_copies_ok: parsed.data.copies_ok,
  });
  const message = {
    delivered: "Marked delivered",
    returned: parsed.data.copies_ok ? "Marked returned; copies back in stock" : "Marked returned",
    lost: "Marked lost",
  }[parsed.data.status];
  return done(error, message);
}

export async function whatsappSentAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_parcel_whatsapp_sent", { p_parcel: parsed.data.id });
  return done(error, "Marked as sent");
}

// --- Cards and reviewed drafts (Prepare post) ------------------------------------------------

/** Stale-draft refusals (40001) carry their own message; everything else goes through friendlyDbError. */
const draftError = (error: { code?: string; message?: string }) =>
  error.code === "40001" && error.message ? error.message : friendlyDbError(error);

export async function savePostCardAction(input: PostCardInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postCardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { data: id, error } = await ctx.supabase.rpc("post_card_save", {
    p_id: d.id,
    p_batch: d.batch_id,
    p_class: d.class_id,
    p_name: d.name,
    p_code: d.code || null,
    p_ref_pattern: d.ref_pattern || null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Card saved", data: { id } };
}

export async function archivePostCardAction(input: { id: string; archived: boolean }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ id: uuid, archived: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_card_archive", { p_id: parsed.data.id, p_archived: parsed.data.archived });
  return done(error, parsed.data.archived ? "Card archived" : "Card restored");
}

/**
 * The open draft for this month, or a new one: another round once the first is released.
 * Late students get what everyone else got, so a new round starts with the class sets of the one before it.
 */
export async function openPostDraftAction(input: { batch_id: string; month: string }): Promise<ActionResult<{ id: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ batch_id: uuid, month: monthKey }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { batch_id, month } = parsed.data;
  try {
    const before = await getPostOverview(ctx.supabase, batch_id, month);
    if (before.draft?.state === "open") return { ok: true, message: "", data: { id: before.draft.id } };
    const { data: id, error } = await ctx.supabase.rpc("post_draft_open", {
      p_batch: batch_id,
      p_month: monthKeyToDate(month),
      p_kind: before.has_main ? "top_up" : "main",
    });
    if (error) throw error;
    const sets = before.draft
      ? before.cards
          .filter((c) => !c.archived)
          .flatMap((c) => [
            ...(c.base_explicit && c.base.length ? [{ card: c.id, kind: "base" as const, items: c.base }] : []),
            ...(c.extras.length ? [{ card: c.id, kind: "extra" as const, items: c.extras }] : []),
          ])
      : [];
    for (const s of sets) {
      const { error: failed } = await ctx.supabase.rpc("post_draft_set_save", {
        p_draft: id,
        p_card: s.card,
        p_kind: s.kind,
        p_month: s.kind === "base" ? monthKeyToDate(month) : null,
        p_items: s.items.map((t) => ({ tute_id: t.tute_id, qty: t.qty })),
      });
      if (failed) throw failed;
    }
    return { ok: true, message: "", data: { id } };
  } catch (err) {
    return { ok: false, error: friendlyDbError(err as { code?: string; message?: string }) };
  }
}

/** Take away a round before its packing starts. restorePostRoundAction brings it back with its lists. */
export async function removePostRoundAction(input: { draft_id: string }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ draft_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_top_up_remove", { p_draft: parsed.data.draft_id });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Round removed" };
}

export async function restorePostRoundAction(input: { draft_id: string }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ draft_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_top_up_restore", { p_draft: parsed.data.draft_id });
  return done(error, "The round is back");
}

/** Is this student already in an earlier round? `same: null` takes the answer back. */
export async function postSentBeforeAction(input: { row_id: string; key: string; same: boolean | null }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ row_id: uuid, key: z.string().min(1).max(1000), same: z.boolean().nullable() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { error } = await ctx.supabase.rpc("post_draft_sent_before", { p_row: d.row_id, p_key: d.key, p_same: d.same });
  return done(error, "Saved");
}

/** Put a checked list on its class, then confirm the addresses with nothing wrong. */
async function applyList(supabase: SupabaseClient<Database>, draftId: string, uploadId: string, revision: number) {
  const result = await applyUpload(supabase, draftId, uploadId, revision);
  const { error } = await supabase.rpc("post_draft_confirm_clean", { p_draft: draftId });
  if (error) throw error;
  return result;
}

/**
 * Save one class's list. A new list, or one that only adds students, is saved at once. One that would take
 * students off or write over a change made by hand comes back with what it would do, for a person to decide.
 */
export async function savePostListAction(input: PostStageInput): Promise<ActionResult<{ saved: boolean; uploadId: string; diff: UploadDiff }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postStageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  try {
    const { data: uploadId, error } = await ctx.supabase.rpc("post_draft_stage", {
      p_draft: d.draft_id,
      p_card: d.card_id,
      p_file_name: d.file_name,
      p_rows: d.rows,
    });
    if (error) throw error;
    const diff = await reviewUpload(ctx.supabase, d.draft_id, uploadId);
    const saved = !diff.removed.length && !diff.conflicts.length;
    if (saved) await applyList(ctx.supabase, d.draft_id, uploadId, diff.revision);
    return { ok: true, message: saved ? "List saved" : "", data: { saved, uploadId, diff } };
  } catch (err) {
    return { ok: false, error: draftError(err as { code?: string; message?: string }) };
  }
}

/** "Use the new list": the person has seen what it changes. */
export async function applyPostListAction(input: PostApplyInput): Promise<ActionResult<ApplyResult>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postApplySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  try {
    return { ok: true, message: "New list saved", data: await applyList(ctx.supabase, d.draft_id, d.upload_id, d.revision) };
  } catch (err) {
    return { ok: false, error: draftError(err as { code?: string; message?: string }) };
  }
}

export async function savePostDraftRowAction(input: PostDraftRowInput): Promise<ActionResult<{ revision: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postDraftRowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data: revision, error } = await ctx.supabase.rpc("post_draft_row_save", {
    p_row: parsed.data.id,
    p_values: parsed.data.values,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Saved", data: { revision } };
}

// --- Contents (sets, extras, individual choices, learners and households) --------------------

type Revision = ActionResult<{ revision: number }>;
const revised = (error: { code?: string; message?: string } | null, revision: number | null, message: string): Revision =>
  error ? { ok: false, error: friendlyDbError(error) } : { ok: true, message, data: { revision: revision ?? 0 } };

export async function savePostSetAction(input: PostSetInput): Promise<Revision> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postSetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { data, error } = await ctx.supabase.rpc("post_draft_set_save", {
    p_draft: d.draft_id,
    p_card: d.card_id,
    p_kind: d.kind,
    p_month: d.month ? monthKeyToDate(d.month) : null,
    p_items: d.items,
  });
  return revised(error, data, d.kind === "extra" ? "Extras saved" : "Standard set saved");
}

export async function savePostChoicesAction(input: PostChoicesInput): Promise<Revision> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postChoicesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_draft_choice_save", {
    p_row: parsed.data.row_id,
    p_items: parsed.data.items,
  });
  return revised(error, data, parsed.data.items.length ? "Parcel contents saved" : "Back to the class set");
}

/** Add special students, change what they get, or make them ordinary again. Undo is the same call with what was there. */
export async function savePostSpecialsAction(input: PostSpecialsInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postSpecialsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { draft_id, rows } = parsed.data;
  const { error } = await ctx.supabase.rpc("post_draft_special_save", { p_draft: draft_id, p_rows: rows });
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (rows.every((r) => "row_id" in r)) return { ok: true, message: "Saved" };
  // New labels with nothing wrong need no look, as on a class list.
  const { error: unread } = await ctx.supabase.rpc("post_draft_confirm_clean", { p_draft: draft_id });
  return done(unread, "Special students saved");
}

/** A parcel for someone with no uploaded row. It goes as its own special with exactly these books. */
export async function addPostOneOffAction(input: PostOneOffInput): Promise<ActionResult<{ id: string; revision: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postOneOffSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_draft_one_off_add", {
    p_draft: parsed.data.draft_id,
    p_card: parsed.data.card_id,
    p_values: parsed.data.values,
    p_items: parsed.data.items,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  const r = data as { id: string; revision: number };
  return { ok: true, message: "One-off parcel added", data: { id: r.id, revision: r.revision } };
}

export async function removePostOneOffAction(input: { row_id: string }): Promise<Revision> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ row_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_draft_one_off_remove", { p_row: parsed.data.row_id });
  return revised(error, data, "One-off parcel removed");
}

/** Apply the card's extras (yes) or none (no) to exactly the new students picked. */
export async function decidePostExtrasAction(input: PostRowsPickInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postRowsPickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data: n, error } = await ctx.supabase.rpc("post_draft_extras_decide", {
    p_draft: parsed.data.draft_id,
    p_rows: parsed.data.row_ids,
    p_apply: parsed.data.yes,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.yes ? `Extras for ${n ?? 0}` : `No extras for ${n ?? 0}` };
}

/** Confirm (yes) or undo (no) that rows on different cards are one learner. */
export async function samePostLearnerAction(input: PostRowsPickInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postRowsPickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_draft_same_learner", {
    p_draft: parsed.data.draft_id,
    p_rows: parsed.data.row_ids,
    p_same: parsed.data.yes,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.yes ? "One student, one parcel" : "Kept as different students" };
}

/** Take a student's rows off a class they are on by mistake (yes), or bring them back (no). */
export async function removePostClassRowsAction(input: PostRowsPickInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postRowsPickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc(parsed.data.yes ? "post_draft_rows_remove" : "post_draft_rows_restore", {
    p_draft: parsed.data.draft_id,
    p_rows: parsed.data.row_ids,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.yes ? "Removed from the other class" : "Back on the class list" };
}

/** Combine (yes) learners at one home into one parcel, or separate them (no). */
export async function postHouseholdAction(input: PostRowsPickInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postRowsPickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_draft_household", {
    p_draft: parsed.data.draft_id,
    p_rows: parsed.data.row_ids,
    p_combine: parsed.data.yes,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.yes ? "One parcel for this home" : "Separate parcels" };
}

export async function setPostGroupingAction(input: { draft_id: string; grouping: "contents" | "card" }): Promise<Revision> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ draft_id: uuid, grouping: z.enum(["contents", "card"]) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_draft_grouping", {
    p_draft: parsed.data.draft_id,
    p_grouping: parsed.data.grouping,
  });
  return revised(error, data, parsed.data.grouping === "card" ? "Cards kept separate" : "Identical parcels packed together");
}

/** Link or unlink Tute stock for every batch. Rounds already released keep the setting they were released with. */
export async function setPostStockLinkAction(on: boolean): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_stock_link_set", { p_on: parsed.data });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return {
    ok: true,
    message: parsed.data ? "Tute stock linked. Count the shelf before you release" : "Tute stock unlinked",
  };
}

/**
 * Start packing: reserves copies (while linked to Tute stock) and freezes the parcels. A retry with the same
 * request opens the same round. `confirm` first confirms addresses with nothing wrong that nobody has looked at.
 */
export async function releasePostAction(input: PostReleaseInput): Promise<ActionResult<{ roundId: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postReleaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  let { revision, fingerprint } = d;
  try {
    if (d.confirm) {
      const { data: confirmed, error } = await ctx.supabase.rpc("post_draft_confirm_clean", { p_draft: d.draft_id });
      if (error) throw error;
      if (confirmed) {
        const now = await previewPost(ctx.supabase, d.draft_id);
        // Anything else that changed since the page was read must be seen first.
        if (now.revision !== d.revision + 1) return { ok: false, error: "Someone changed this sheet just now. Look at it again, then start." };
        ({ revision, fingerprint } = now);
      }
    }
    const { data: roundId, error } = await ctx.supabase.rpc("post_draft_release", {
      p_draft: d.draft_id,
      p_revision: revision,
      p_fingerprint: fingerprint,
      p_request: d.request_id,
    });
    if (error) throw error;
    revalidate();
    return { ok: true, message: "Packing can start", data: { roundId } };
  } catch (err) {
    return { ok: false, error: draftError(err as { code?: string; message?: string }) };
  }
}

export type FoundParcel = { id: string; roundId: string; name: string; month: string; roundNo: number; status: PostParcelStatus; tracking: string | null };

/** Any parcel of any month, by name, phone or tracking number. Newest months first. */
export async function findPostParcelsAction(query: string): Promise<ActionResult<FoundParcel[]>> {
  const ctx = await getActionContext({ page: "post" });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  // Only letters, digits and plain separators reach the filter, so nothing typed can change its meaning.
  const q = z.string().max(60).catch("").parse(query).replace(/[^\p{L}\p{M}\p{N}\- ]/gu, " ").replace(/\s+/g, " ").trim();
  if (q.length < 3) return { ok: true, message: "", data: [] };
  const digits = q.replace(/\D/g, "").replace(/^0/, "");
  const { data, error } = await ctx.supabase
    .from("post_parcels")
    .select("id, round_id, full_name, status, tracking_no, post_rounds!inner(month, round_no, status)")
    .neq("status", "void")
    .neq("post_rounds.status", "cancelled")
    .or([`full_name.ilike."%${q}%"`, `tracking_no.ilike."%${q}%"`, ...(digits.length >= 6 ? [`whatsapp.ilike."%${digits}%"`] : [])].join(","))
    .order("post_rounds(month)", { ascending: false })
    .limit(20);
  if (error) return { ok: false, error: friendlyDbError(error) };
  const found = data.map((p) => ({
    id: p.id,
    roundId: p.round_id,
    name: p.full_name,
    month: p.post_rounds.month.slice(0, 7),
    roundNo: p.post_rounds.round_no,
    status: p.status,
    tracking: p.tracking_no,
  }));
  return { ok: true, message: "", data: found };
}

// --- Reviewed lists as files -------------------------------------------------------------------

/** Reviewed values under the original headings; the name and Description stay as the file gave them. */
const writeReviewed = (rows: PostDraftRow[]) =>
  writeRoster(
    rows.map((r) => ({
      name: r.source.name,
      address: r.address,
      city: r.city,
      mobile1: r.phone1 ?? r.source.mobile1,
      mobile2: r.phone2 ?? r.source.mobile2,
      description: r.source.description,
    })),
  );

/** One card's reviewed list as CSV with the six original headings. Coordinators with edit access only. */
export async function exportPostCardAction(input: { draft_id: string; card_id: string }): Promise<ActionResult<{ csv: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ draft_id: uuid, card_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    const { rows } = await getPostRows(ctx.supabase, parsed.data.draft_id, { cardId: parsed.data.card_id, limit: 5000 });
    // One-off parcels are not on the card's file; exporting them would double them on the next upload.
    const listed = rows.filter((r) => !r.source.one_off);
    return { ok: true, message: `${listed.length} rows exported`, data: { csv: writeReviewed(listed) } };
  } catch (err) {
    return { ok: false, error: friendlyDbError(err as { message?: string }) };
  }
}

// --- Label Studio --------------------------------------------------------------------------------

/** Fix one released label. The parcel and its tracking number stay; the new label must be applied. */
export async function correctPostLabelAction(input: PostLabelCorrectInput): Promise<ActionResult<{ rev: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postLabelCorrectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { data: rev, error } = await ctx.supabase.rpc("post_parcel_correct", {
    p_parcel: d.parcel_id,
    p_rev: d.rev,
    p_values: d.values,
    p_address_book: d.address_book,
  });
  if (error) return { ok: false, error: draftError(error) };
  return {
    ok: true,
    message: rev === d.rev ? "Nothing changed on the label" : "Label corrected. Print and apply the new one.",
    data: { rev },
  };
}

/** Freeze what is about to print: the exact parcels and their label revisions, in print order. */
export async function createPostLabelJobAction(input: PostLabelJobInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await labeler();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postLabelJobSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { data: id, error } = await ctx.supabase.rpc("post_label_job_create", {
    p_round: d.round_id,
    p_scope: d.scope,
    p_tray: d.tray,
    p_ids: d.ids,
    p_mode: d.mode,
    p_layout: d.layout,
    p_first_slot: d.first_slot,
    p_dividers: d.dividers,
    p_reverse: d.reverse,
    p_sheets: d.sheets,
    p_reason: d.reason || null,
    p_request: d.request_id,
  });
  if (error) return { ok: false, error: draftError(error) };
  return { ok: true, message: "Labels ready to print", data: { id } };
}

/** One press for a line of the posting sheet: its labels came out and are stuck on. Off takes that back. */
export async function postLabelsOnAction(input: PostLabelsOnInput): Promise<ActionResult> {
  const ctx = await labeler();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postLabelsOnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data: n, error } = await ctx.supabase.rpc("post_labels_on", {
    p_round: parsed.data.round_id,
    p_trays: parsed.data.trays,
    p_on: parsed.data.on,
  });
  if (error) return { ok: false, error: draftError(error) };
  return { ok: true, message: parsed.data.on ? `${n} label${n === 1 ? " is" : "s are"} on` : "Labels are off again" };
}

export async function savePostLabelLayoutAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postLabelLayoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data: id, error } = await ctx.supabase.rpc("post_label_layout_save", {
    p_name: parsed.data.name,
    p_layout: parsed.data.layout,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: `Layout ${parsed.data.name} saved`, data: { id } };
}

export async function deletePostLabelLayoutAction(input: { id: string }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_label_layout_delete", { p_id: parsed.data.id });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Layout deleted" };
}

/** Logged approval that one label's text may print as a tight fit at this cell size. */
export async function approvePostTightFitAction(input: { batch_id: string; key: string; code: string }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postTightFitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_label_fit_approve", {
    p_batch: parsed.data.batch_id,
    p_key: parsed.data.key,
    p_code: parsed.data.code,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: `Tight fit approved for ${parsed.data.code}` };
}

/** The Labels tab loads only when opened: the draft's labels, saved layouts and approved tight fits. */
export async function loadPostLabelStudioAction(input: {
  draft_id: string;
  batch_id: string;
}): Promise<ActionResult<{ labels: PostDraftLabel[]; layouts: PostLabelLayout[]; fits: string[] }>> {
  const ctx = await getActionContext({ page: "post" });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ draft_id: uuid, batch_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    const [labels, layouts, fits] = await Promise.all([
      getPostDraftLabels(ctx.supabase, parsed.data.draft_id),
      getPostLabelLayouts(ctx.supabase),
      getPostLabelFits(ctx.supabase, parsed.data.batch_id),
    ]);
    return { ok: true, message: "", data: { labels, layouts, fits } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not load the labels." };
  }
}

/** The sender sheet loads on its own: it needs no list, draft or round. */
export async function loadPostSenderAction(): Promise<ActionResult<{ sender: PostSender | null; layouts: PostLabelLayout[] }>> {
  const ctx = await getActionContext({
    anyPage: [
      { page: "post", edit: false },
      { page: "post_label", edit: true },
    ],
  });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  try {
    const [sender, layouts] = await Promise.all([getPostSender(ctx.supabase), getPostLabelLayouts(ctx.supabase)]);
    return { ok: true, message: "", data: { sender, layouts } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not load the sender details." };
  }
}

export async function savePostSenderAction(input: PostSenderInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postSenderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const { error } = await ctx.supabase.rpc("post_sender_save", {
    p_name: d.name,
    p_address: d.address,
    p_city: d.city,
    p_phone1: d.phone1,
    p_phone2: d.phone2,
    p_layout: d.layout,
  });
  return done(error, "Sender details saved");
}

// --- Packing station -----------------------------------------------------------------------------

export async function claimPostTrayAction(input: PostTrayClaimInput): Promise<ActionResult<TrayState>> {
  const ctx = await packer();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postTrayClaimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_tray_claim", {
    p_round: parsed.data.round_id,
    p_tray: parsed.data.tray,
    p_takeover: parsed.data.takeover,
  });
  if (error) return { ok: false, error: draftError(error) };
  revalidate();
  return {
    ok: true,
    message: parsed.data.takeover ? "Tray taken over" : "Tray claimed",
    data: data as unknown as TrayState,
  };
}

/** Record N identical parcels packed in bulk. Safe to retry with the same request_id. */
export async function savePostPackedAction(input: PostTrayPackInput): Promise<ActionResult<TrayState>> {
  const ctx = await packer();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postTrayPackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_tray_pack", {
    p_round: parsed.data.round_id,
    p_tray: parsed.data.tray,
    p_qty: parsed.data.qty,
    p_version: parsed.data.version,
    p_request: parsed.data.request_id,
  });
  if (error) return { ok: false, error: draftError(error) };
  revalidate();
  return {
    ok: true,
    message: `Saved ${parsed.data.qty} packed`,
    data: data as unknown as TrayState,
  };
}

/** Reverse the last unlabelled packing save on a tray. */
export async function undoPostPackedAction(input: PostTrayUndoInput): Promise<ActionResult<TrayState>> {
  const ctx = await packer();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postTrayUndoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("post_tray_undo", {
    p_round: parsed.data.round_id,
    p_tray: parsed.data.tray,
    p_version: parsed.data.version,
    p_request: parsed.data.request_id,
  });
  if (error) return { ok: false, error: draftError(error) };
  revalidate();
  return { ok: true, message: "Last packed count undone", data: data as unknown as TrayState };
}

export async function assignPostRoundStaffAction(input: PostRoundAssignInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = postRoundAssignSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("post_round_assign", {
    p_round: parsed.data.round_id,
    p_staff: parsed.data.staff_id,
    p_duty: parsed.data.duty,
    p_on: parsed.data.on,
  });
  return done(error, parsed.data.on ? "Staff member assigned" : "Staff member removed");
}

/** Refresh safe packing counts on focus or reconnect without pulling any recipient contacts. */
export async function refreshPackingSummaryAction(input: { round_id: string }): Promise<ActionResult<PackingSummary>> {
  const ctx = await getActionContext({
    anyPage: [
      { page: "post" },
      { page: "post_pack", edit: true },
      { page: "post_label", edit: true },
    ],
  });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ round_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    const summary = await getPackingSummary(ctx.supabase, parsed.data.round_id);
    if (!summary) return { ok: false, error: "Round not found." };
    return { ok: true, message: "", data: summary };
  } catch (err) {
    return { ok: false, error: friendlyDbError(err as { message?: string }) };
  }
}

/** Load delivery & tracking fields on demand for authorised label operators and coordinators only. */
export async function loadPostRoundLabelsAction(input: { round_id: string }): Promise<ActionResult<PostRoundLabels>> {
  const ctx = await labeler();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ round_id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  try {
    const data = await getPostRoundLabels(ctx.supabase, parsed.data.round_id);
    if (!data) return { ok: false, error: "Round not found." };
    return { ok: true, message: "", data };
  } catch (err) {
    return { ok: false, error: friendlyDbError(err as { message?: string }) };
  }
}
