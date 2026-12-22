"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError, uuid } from "@/lib/core/validation";

const RECEIPTS = "expense-receipts";
const money = z.coerce.number().positive("Enter an amount above 0").max(10_000_000, "That amount is too large");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const receiptPath = z.string().min(3).max(400);

const requestSchema = z
  .object({
    id: uuid.nullable(),
    version: z.number().int().min(0),
    kind: z.enum(["purchase", "paid"]),
    category: z.enum(["stationery", "equipment", "transport", "venue", "online", "refreshments", "repairs", "other"]),
    title: z.string().trim().min(1, "Say what it is for").max(150),
    note: z.string().trim().max(1000),
    amount: money,
    spent_on: day.nullable(),
    class_id: uuid.nullable(),
    payer: z.enum(["me", "organisation"]),
    external_ref: z.string().trim().max(100),
    receipt_path: receiptPath.nullable(),
    receipt_name: z.string().max(200).nullable(),
  })
  // An edit with no new receipt keeps the one already sent; the database checks the rest.
  .refine((v) => v.kind === "purchase" || ((v.receipt_path || v.id) && v.spent_on), {
    message: "Add the receipt and the date you paid.",
  });

const done = () => {
  revalidatePath("/work/requests");
  revalidatePath("/admin/money");
};

/** A new request, or an edit while it is still pending. */
export async function submitExpenseAction(input: z.input<typeof requestSchema>): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("submit_expense", {
    p_id: v.id,
    p_version: v.version,
    p_kind: v.kind,
    p_category: v.category,
    p_title: v.title,
    p_note: v.note,
    p_amount: v.amount,
    p_spent_on: v.spent_on,
    p_class: v.class_id,
    p_session: null,
    p_payer: v.payer,
    p_ref: v.external_ref,
    p_receipt_path: v.receipt_path,
    p_receipt_name: v.receipt_name,
  });
  // Also after a refusal, which often means the screen is old.
  done();
  if (error || !data) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: v.id ? "Request updated" : "Request sent", data: { id: data } };
}

const receiptSchema = z.object({
  id: uuid,
  version: z.number().int().min(1),
  receipt_path: receiptPath,
  receipt_name: z.string().max(200),
  actual: money,
  spent_on: day,
  external_ref: z.string().trim().max(100),
});

/** The receipt for an authorised purchase. */
export async function addExpenseReceiptAction(input: z.input<typeof receiptSchema>): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = receiptSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("add_expense_receipt", {
    p_id: v.id,
    p_version: v.version,
    p_path: v.receipt_path,
    p_name: v.receipt_name,
    p_actual: v.actual,
    p_spent_on: v.spent_on,
    p_ref: v.external_ref,
  });
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Receipt sent" };
}

const versioned = z.object({ id: uuid, version: z.number().int().min(1) });

export async function withdrawExpenseAction(input: z.input<typeof versioned>): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = versioned.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Request not found." };
  const { error } = await ctx.supabase.rpc("withdraw_expense", {
    p_id: parsed.data.id,
    p_version: parsed.data.version,
  });
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Request withdrawn" };
}

const decisionSchema = z
  .object({
    id: uuid,
    version: z.number().int().min(1),
    decision: z.enum(["authorise", "accept_receipt", "decline", "reimburse"]),
    note: z.string().trim().max(1000),
    amount: money.nullable(),
    reference: z.string().trim().max(100).nullable(),
  })
  .refine((v) => v.decision !== "decline" || v.note.length >= 3, { message: "Say why it is declined." })
  .refine((v) => v.decision !== "reimburse" || Boolean(v.reference), {
    message: "Add the transfer or cash reference.",
  });

/** A main admin's decision. The database refuses one on their own request. */
export async function decideExpenseAction(input: z.input<typeof decisionSchema>): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("decide_expense", {
    p_id: v.id,
    p_version: v.version,
    p_decision: v.decision,
    p_note: v.note,
    p_amount: v.amount,
    p_ref: v.reference,
  });
  done();
  if (error) return { ok: false, error: friendlyDbError(error) };
  const message = {
    authorise: "Purchase authorised",
    accept_receipt: "Receipt accepted",
    decline: "Declined",
    reimburse: "Reimbursement recorded",
  }[v.decision];
  return { ok: true, message };
}

/** A 60-second link to a receipt: for the member who sent it and main admins only. */
export async function openReceiptAction(input: { id: string }): Promise<ActionResult<{ url: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ id: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Receipt not found." };
  // Row security returns the request only to its member or a main admin.
  const { data } = await ctx.supabase
    .from("expense_requests")
    .select("requested_by, receipt_path")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!data?.receipt_path) return { ok: false, error: "This receipt is not available to you." };
  if (data.requested_by !== ctx.profile.id && !(await getActionContext({ mainAdmin: true }))) {
    return { ok: false, error: "This receipt is not available to you." };
  }
  const { data: signed, error } = await ctx.supabase.storage.from(RECEIPTS).createSignedUrl(data.receipt_path, 60);
  if (error || !signed) return { ok: false, error: "This receipt can't be opened right now." };
  return { ok: true, data: { url: signed.signedUrl } };
}
