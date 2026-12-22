"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError, uuid } from "@/lib/core/validation";

const done = () => {
  revalidatePath("/admin/class-ops");
  revalidatePath("/profile");
};

const assetSchema = z.object({
  id: uuid.nullable(),
  tag: z.string().trim().min(1, "Give it a tag").max(40),
  name: z.string().trim().min(1, "Name the item").max(120),
  notes: z.string().trim().max(500),
});

/** Add an item or change its tag, name or notes (equipment editors). */
export async function saveAssetAction(input: z.input<typeof assetSchema>): Promise<ActionResult> {
  const ctx = await getActionContext({ page: "equipment", edit: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = assetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("save_asset", {
    p_id: v.id,
    p_tag: v.tag,
    p_name: v.name,
    p_notes: v.notes,
  });
  if (error) {
    return {
      ok: false,
      error: error.code === "23505" ? `Another item already has the tag ${v.tag}.` : friendlyDbError(error),
    };
  }
  done();
  return { ok: true, message: v.id ? "Item saved" : "Item added" };
}

const moveSchema = z.object({
  id: uuid,
  version: z.number().int().min(1),
  event: z.enum(["offer", "acknowledge", "decline", "return", "damage", "loss", "repair", "retire"]),
  member: uuid.nullable(),
  condition: z.enum(["good", "fair", "damaged"]).nullable(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  note: z.string().trim().max(500),
});

const MESSAGES: Record<z.infer<typeof moveSchema>["event"], string> = {
  offer: "Offered. They confirm it on their profile.",
  acknowledge: "Confirmed: it is with you",
  decline: "Declined",
  return: "Returned",
  damage: "Damage reported",
  loss: "Loss reported",
  repair: "Sent to repair",
  retire: "Retired",
};

/** One move of an item. The database checks who may make it. */
export async function moveAssetAction(input: z.input<typeof moveSchema>): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("move_asset", {
    p_asset: v.id,
    p_version: v.version,
    p_event: v.event,
    p_member: v.member,
    p_condition: v.condition,
    p_due: v.due,
    p_note: v.note,
  });
  // Also after a refusal, which often means the screen is old.
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: MESSAGES[v.event] };
}
