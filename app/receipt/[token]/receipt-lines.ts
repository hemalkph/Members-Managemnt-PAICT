import { formatDateNumeric, formatLKR } from "@/lib/core/format";
import { dateToMonthKey, monthLabel } from "@/lib/core/month";
import { code39Bars } from "@/lib/payments/code39";
import { isReceiptToken, receiptState } from "@/lib/payments/receipt";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

/** What a paid receipt prints. Shared by the page and the saved image. */
export type ReceiptLines = {
  firstName: string;
  monthLabel: string;
  payslipNo: string;
  salary: string | null;
  work: string | null;
  items: number;
  total: number;
  paidOn: string;
  reference: string | null;
  bars: { x: number; w: number }[];
};

type ReceiptRow = Database["public"]["Functions"]["payout_receipt"]["Returns"][number];

// Amounts on the slip, without the "Rs." (the total line prints it once).
const amount = (n: number) => (n > 0 ? formatLKR(n).replace(/^Rs\.\s*/, "") : null);

export function receiptLines(r: ReceiptRow): ReceiptLines {
  return {
    firstName: r.first_name,
    monthLabel: monthLabel(dateToMonthKey(r.month)),
    payslipNo: r.payslip_no,
    salary: amount(Number(r.salary_amount)),
    work: amount(Number(r.work_amount)),
    items: r.approved_items,
    total: Number(r.total_amount),
    paidOn: formatDateNumeric(r.paid_on),
    reference: r.payment_reference,
    bars: code39Bars(r.payslip_no),
  };
}

/** The receipt for a link's code: its lines, "void" (unpaid, unknown or bad code) or "error" (database failed). */
export async function loadReceipt(token: string): Promise<ReceiptLines | "void" | "error"> {
  if (!isReceiptToken(token)) return "void";
  const r = receiptState(await (await createClient()).rpc("payout_receipt", { p_token: token }).maybeSingle());
  return typeof r === "string" ? r : receiptLines(r);
}
