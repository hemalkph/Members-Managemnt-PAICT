import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ExpenseCategory, ExpenseKind, ExpenseState } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type ExpenseHistory = { decision: string; note: string; amount: number | null; at: string; by: string | null };

export type ExpenseView = {
  id: string;
  version: number;
  requestedBy: string;
  requesterName: string;
  kind: ExpenseKind;
  category: ExpenseCategory;
  title: string;
  note: string;
  amount: number;
  authorisedAmount: number | null;
  actualAmount: number | null;
  spentOn: string | null;
  classId: string | null;
  className: string | null;
  payer: "me" | "organisation";
  externalRef: string;
  hasReceipt: boolean;
  receiptName: string | null;
  state: ExpenseState;
  reimbursedRef: string | null;
  reimbursedAt: string | null;
  createdAt: string;
  history: ExpenseHistory[];
  /** Other requests that look like the same bill: same amount and date, or the same reference. */
  duplicates: string[];
};

const COLUMNS =
  "id, version, requested_by, kind, category, title, note, amount, authorised_amount, actual_amount, spent_on, class_id, payer, external_ref, receipt_path, receipt_name, state, reimbursed_ref, reimbursed_at, created_at";

type Row = Database["public"]["Tables"]["expense_requests"]["Row"];

async function shape(client: Client, rows: Row[], withDuplicates: boolean): Promise<ExpenseView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [{ data: history }, { data: names }, { data: classes }] = await Promise.all([
    client
      .from("expense_decisions")
      .select("request_id, decision, note, amount, created_at, decided_by")
      .in("request_id", ids)
      .order("created_at"),
    client.rpc("active_member_names"),
    client.rpc("expense_class_options"),
  ]);
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.name]));
  const classOf = new Map((classes ?? []).map((c) => [c.id, c.name]));
  const byRequest = new Map<string, ExpenseHistory[]>();
  for (const h of history ?? []) {
    const list = byRequest.get(h.request_id) ?? [];
    list.push({
      decision: h.decision,
      note: h.note,
      amount: h.amount === null ? null : Number(h.amount),
      at: h.created_at,
      by: h.decided_by ? (nameOf.get(h.decided_by) ?? "A former member") : null,
    });
    byRequest.set(h.request_id, list);
  }

  const live = rows.filter((r) => r.state !== "declined" && r.state !== "withdrawn");
  const duplicatesOf = (r: Row) => {
    if (!withDuplicates) return [];
    const amount = Number(r.actual_amount ?? r.amount);
    const ref = r.external_ref.trim().toLowerCase();
    return live
      .filter(
        (o) =>
          o.id !== r.id &&
          ((ref && o.external_ref.trim().toLowerCase() === ref) ||
            (r.spent_on && o.spent_on === r.spent_on && Number(o.actual_amount ?? o.amount) === amount)),
      )
      .map((o) => o.title);
  };

  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    requestedBy: r.requested_by,
    requesterName: nameOf.get(r.requested_by) ?? "A former member",
    kind: r.kind,
    category: r.category,
    title: r.title,
    note: r.note,
    amount: Number(r.amount),
    authorisedAmount: r.authorised_amount === null ? null : Number(r.authorised_amount),
    actualAmount: r.actual_amount === null ? null : Number(r.actual_amount),
    spentOn: r.spent_on,
    classId: r.class_id,
    className: r.class_id ? (classOf.get(r.class_id) ?? "An archived class") : null,
    payer: r.payer,
    externalRef: r.external_ref,
    hasReceipt: Boolean(r.receipt_path),
    receiptName: r.receipt_name,
    state: r.state,
    reimbursedRef: r.reimbursed_ref,
    reimbursedAt: r.reimbursed_at,
    createdAt: r.created_at,
    history: byRequest.get(r.id) ?? [],
    duplicates: duplicatesOf(r),
  }));
}

/** The member's own requests, newest first. */
export async function getMyExpenses(client: Client, userId: string): Promise<ExpenseView[]> {
  const { data, error } = await client
    .from("expense_requests")
    .select(COLUMNS)
    .eq("requested_by", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return shape(client, (data ?? []) as Row[], false);
}

/**
 * The main admins' queue: requests waiting on a decision or a reimbursement, oldest first,
 * plus the last 30 days of decided ones for duplicate checks.
 */
export async function getExpenseQueue(client: Client): Promise<ExpenseView[]> {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data, error } = await client
    .from("expense_requests")
    .select(COLUMNS)
    .or(`state.in.(pending,authorised,accepted),created_at.gte.${since}`)
    .order("created_at")
    .limit(300);
  if (error) throw new Error(error.message);
  return shape(client, (data ?? []) as Row[], true);
}

export async function getExpenseClassOptions(client: Client): Promise<{ id: string; name: string }[]> {
  const { data } = await client.rpc("expense_class_options");
  return data ?? [];
}
