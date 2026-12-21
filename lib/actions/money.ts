"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { monthKeyToDate, monthLabel } from "@/lib/core/month";
import { classFeeSchema, firstError, type ClassFeeInput } from "@/lib/core/validation";

/** Set or change a class's monthly fee from a month onwards (main admins only). */
export async function setClassFeeAction(input: ClassFeeInput): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = classFeeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("class_fee_set", {
    p_class: parsed.data.class_id,
    p_from_month: monthKeyToDate(parsed.data.from_month),
    p_fee: parsed.data.fee,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePath("/admin/money");
  return { ok: true, message: `Fee saved from ${monthLabel(parsed.data.from_month)}.` };
}

const splitSchema = z.object({
  source: z.string().regex(/^(print|post|expense|staff):[A-Za-z0-9-]{1,60}$/),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  shares: z
    .array(z.object({ class_id: z.uuid(), bp: z.number().int().min(1).max(10000) }))
    .max(60)
    .refine((s) => s.reduce((n, x) => n + x.bp, 0) <= 10000, "The shares add up to more than 100%.")
    .refine((s) => new Set(s.map((x) => x.class_id)).size === s.length, "Each class can have one share."),
});

/** Share one cost between classes, or clear the split (main admins only). The old split is kept. */
export async function saveCostSplitAction(input: z.input<typeof splitSchema>): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = splitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("save_cost_split", {
    p_source: parsed.data.source,
    p_month: monthKeyToDate(parsed.data.month),
    p_shares: parsed.data.shares,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath("/admin/money");
  return { ok: true, message: parsed.data.shares.length ? "Split saved" : "Back to unallocated" };
}
