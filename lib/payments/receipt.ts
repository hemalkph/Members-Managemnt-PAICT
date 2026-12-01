import { formatDateNumeric, formatLKR } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";

/** What a salary receipt message needs. Shared by the Payments page (browser) and tests. */
export type ReceiptInput = {
  memberName: string;
  monthKey: string;
  payslipNo: string;
  salary: number;
  work: number;
  items: number;
  total: number;
  paidOn: string;
  reference: string | null;
  token: string;
};

export function receiptUrl(siteUrl: string, token: string): string {
  return `${siteUrl}/receipt/${token}`;
}

// A plain pattern, not zod: this file ships to the Payments page in the browser.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the value can be a receipt code (a UUID), so bad links never reach the database. */
export function isReceiptToken(value: string): boolean {
  return UUID.test(value);
}

/** The WhatsApp receipt a main admin sends a member after paying them. */
export function receiptWhatsAppText(r: ReceiptInput, siteUrl: string): string {
  const first = r.memberName.trim().split(/\s+/)[0];
  const reference = r.reference?.trim();
  const lines = [`Hi ${first}, your salary for ${monthLabel(r.monthKey)} has been paid! 🎉`, ""];
  if (r.salary > 0) lines.push(`Salary: ${formatLKR(r.salary)}`);
  if (r.work > 0) lines.push(`Work: ${formatLKR(r.work)} (${r.items} item${r.items === 1 ? "" : "s"})`);
  lines.push(`*Total: ${formatLKR(r.total)}*`, "");
  if (reference) lines.push(`Reference: ${reference}`);
  lines.push(
    `Paid on: ${formatDateNumeric(r.paidOn)}`,
    `Payslip No.: ${r.payslipNo}`,
    "",
    `View your receipt: ${receiptUrl(siteUrl, r.token)}`,
    "Thank you for your work! 🙏",
  );
  return lines.join("\n");
}

// No code means the database change hasn't run yet: a link would read "/receipt/undefined".
type Sendable = { total: number; receiptToken: string };

/** Who gets a receipt after a bulk payment: everyone paid something who has a receipt code, in table order. */
export function receiptQueue<T extends Sendable>(rows: T[]): T[] {
  return rows.filter((r) => r.total > 0 && Boolean(r.receiptToken));
}

/** A paid row can get a WhatsApp receipt. */
export function canSendReceipt(row: Sendable & { status: string }): boolean {
  return row.status === "paid" && receiptQueue([row]).length === 1;
}

/** A payslip as the database saved it, straight after "Mark as paid". */
export type SavedPayment = { id: string; status: string; paid_on: string | null; payment_reference: string | null };

/**
 * Who gets a receipt after "Mark as paid", with the date and reference the database holds.
 * Another admin may have paid some of them a moment earlier with their own details.
 */
export function paidReceiptQueue<T extends Sendable & { id: string; status: string; paidOn: string | null; reference: string | null }>(
  rows: T[],
  saved: SavedPayment[],
): T[] {
  const byId = new Map(saved.map((s) => [s.id, s]));
  return receiptQueue(
    rows.flatMap((r) => {
      const s = byId.get(r.id);
      return s?.status === "paid" ? [{ ...r, status: "paid", paidOn: s.paid_on, reference: s.payment_reference }] : [];
    }),
  );
}

/** The receipt page's state from the lookup: the row, "void" when there is none, "error" when the database failed. */
export function receiptState<T>(result: { data: T; error: unknown }): NonNullable<T> | "void" | "error" {
  if (result.error) return "error";
  return result.data ?? "void";
}

/** "Send N remaining": paid rows whose receipt hasn't been sent yet, in table order. */
export function unsentReceiptQueue<T extends Sendable & { status: string; receiptSentAt: string | null }>(rows: T[]): T[] {
  return receiptQueue(rows.filter((r) => r.status === "paid" && !r.receiptSentAt));
}
