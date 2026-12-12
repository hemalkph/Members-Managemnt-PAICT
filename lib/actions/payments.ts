"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { dateToMonthKey, monthKeyToDate, monthLabel } from "@/lib/core/month";
import { payeeBankText, payeesBankText } from "@/lib/payments/bank-message";
import type { SavedPayment } from "@/lib/payments/receipt";
import {
  closeMonthSchema,
  firstError,
  markPaidSchema,
  payoutIdsSchema,
  reopenMonthSchema,
  type CloseMonthInput,
  type MarkPaidInput,
} from "@/lib/core/validation";

function revalidatePayments() {
  revalidatePath("/admin/payments");
  revalidatePath("/admin/analytics");
  revalidatePath("/admin/activity");
  revalidatePath("/payslips");
}

/** Close a month: locks its work and creates a payslip for every member owed money. */
export async function closeMonthAction(input: CloseMonthInput): Promise<ActionResult<{ count: number }>> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = closeMonthSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("close_pay_month", {
    p_month: monthKeyToDate(parsed.data.month),
    p_note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePayments();
  revalidatePath("/admin/review");
  const count = data ?? 0;
  return {
    ok: true,
    message: `${monthLabel(parsed.data.month)} closed · ${count} payslip${count === 1 ? "" : "s"} created`,
    data: { count },
  };
}

/** Reopen a closed month (only while nobody is marked as paid). */
export async function reopenMonthAction(input: { month: string }): Promise<ActionResult> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = reopenMonthSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("reopen_pay_month", { p_month: monthKeyToDate(parsed.data.month) });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePayments();
  revalidatePath("/admin/review");
  return { ok: true, message: `${monthLabel(parsed.data.month)} reopened` };
}

/** Mark payouts as paid (date + optional bank reference) or back to not paid. */
export async function markPaidAction(
  input: MarkPaidInput,
): Promise<ActionResult<{ count: number; saved: SavedPayment[] }>> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = markPaidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;

  const { data, error } = await ctx.supabase.rpc("set_payouts_paid", {
    p_ids: v.ids,
    p_paid: v.paid,
    p_paid_on: v.paid ? v.paid_on : null,
    p_reference: v.paid ? v.reference || null : null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePayments();
  const count = data ?? 0;
  // What the database holds now, so receipts carry the real date and reference
  // (another admin may have paid some of these a moment earlier).
  let saved: SavedPayment[] = [];
  if (v.paid) {
    const { data: rows } = await ctx.supabase
      .from("payouts")
      .select("id, status, paid_on, payment_reference")
      .in("id", v.ids);
    saved = rows ?? [];
  }
  if (count === 0) {
    return { ok: true, message: v.paid ? "Already marked as paid" : "Already marked as not paid", data: { count, saved } };
  }
  return {
    ok: true,
    message: `${count} member${count === 1 ? "" : "s"} marked as ${v.paid ? "paid" : "not paid"}`,
    data: { count, saved },
  };
}

/**
 * Full bank details as WhatsApp text, for whoever makes the transfers: one payout, or
 * several (one numbered message). Every copy is logged like the payroll CSV; if the log
 * can't be written, no details are returned.
 */
export async function payoutBankTextAction(input: {
  ids: string[];
}): Promise<ActionResult<{ text: string; count: number; missing: string[] }>> {
  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = payoutIdsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { ids } = parsed.data;

  const { data: payouts, error } = await ctx.supabase
    .from("payouts")
    .select("id, month, user_id, member_name, total_amount")
    .in("id", ids);
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (!payouts?.length) return { ok: false, error: "Those payslips no longer exist. Refresh the page." };
  payouts.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  const userIds = payouts.map((p) => p.user_id).filter((id): id is string => Boolean(id));
  const { data: banks, error: bankError } = userIds.length
    ? await ctx.supabase
        .from("bank_details")
        .select("user_id, bank_name, branch, account_holder, account_number")
        .in("user_id", userIds)
    : { data: [], error: null };
  if (bankError) return { ok: false, error: friendlyDbError(bankError) };
  const bankByUser = new Map((banks ?? []).map((b) => [b.user_id, b]));

  const payees = payouts.map((p) => ({
    name: p.member_name,
    total: p.total_amount,
    bank: (p.user_id && bankByUser.get(p.user_id)) || null,
  }));
  const label = monthLabel(dateToMonthKey(payouts[0].month));

  let result: { text: string; count: number; missing: string[] };
  if (payees.length === 1) {
    const text = payeeBankText(payees[0]);
    if (!text) return { ok: false, error: `${payees[0].name} hasn't added bank details yet.` };
    result = { text, count: 1, missing: [] };
  } else {
    result = payeesBankText(payees, label);
    if (result.count === 0) return { ok: false, error: "None of them have added bank details yet." };
  }

  const one = payouts.length === 1;
  const { error: logError } = await ctx.supabase.rpc("log_event", {
    p_action: "payroll.bank_copied",
    p_target: one ? payouts[0].user_id : null,
    p_details: { month_label: label, members: result.count },
  });
  if (logError) return { ok: false, error: "Couldn't record this in the activity log, so nothing was copied." };

  revalidatePath("/admin/activity");
  return { ok: true, data: result };
}
