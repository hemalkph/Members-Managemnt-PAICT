import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { friendlyDbError } from "@/lib/core/action-result";
import { monthKeyToDate, shiftMonth } from "@/lib/core/month";
import { buildClassMargins, type MarginCost, type MarginReport, type Share } from "@/lib/money/allocation";
import { buildMoneyMonths, type ClassFeeRow, type MoneyMonth } from "@/lib/money/build";
import { getClosedMonthKeys } from "@/lib/payments";
import { getAnalytics } from "@/lib/payments/analytics";
import type { Database } from "@/lib/supabase/database.types";

export type { ClassFeeRow, MoneyClassCell, MoneyMonth } from "@/lib/money/build";

export const MONEY_MONTHS = 6;

/** The 6 months ending at `month` (oldest first) and every class's fee. Main admins only. */
export async function getMoneyPage(
  supabase: SupabaseClient<Database>,
  month: string,
): Promise<{ months: MoneyMonth[]; fees: ClassFeeRow[]; error: string | null }> {
  const keys = Array.from({ length: MONEY_MONTHS }, (_, i) => shiftMonth(month, i - (MONEY_MONTHS - 1)));
  const range = { p_from: monthKeyToDate(keys[0]), p_to: monthKeyToDate(month) };

  const [income, costs, expenses, fees, analytics, closedKeys] = await Promise.all([
    supabase.rpc("money_income", range),
    supabase.rpc("money_costs", range),
    supabase.rpc("money_expenses", range),
    supabase.rpc("class_fee_list"),
    getAnalytics(supabase, month, MONEY_MONTHS),
    getClosedMonthKeys(supabase),
  ]);

  const failed = income.error ?? costs.error ?? expenses.error ?? fees.error;
  if (failed) return { months: [], fees: [], error: friendlyDbError(failed) };

  return {
    months: buildMoneyMonths(
      keys,
      income.data ?? [],
      costs.data ?? [],
      analytics.months,
      closedKeys,
      expenses.data ?? [],
    ),
    fees: (fees.data ?? []).map((f) => ({
      classId: f.class_id,
      name: f.class_name,
      batch: f.batch_name,
      isActive: f.is_active,
      fee: f.fee === null ? null : Number(f.fee),
      fromMonth: f.from_month,
    })),
    error: null,
  };
}

export type MarginPage = {
  report: MarginReport;
  /** Classes a cost can be split between, with their batch. */
  classes: { id: string; name: string }[];
  /** Live splits by source, for the split editor. */
  splits: Record<string, Share[]>;
  costs: MarginCost[];
  /** Classes whose income is missing a count or a fee. */
  missing: number;
};

/**
 * One month's class margins: known income, direct costs, saved splits and what stays
 * unallocated. Staff pay is one cost for the pay month with the same key.
 */
export async function getClassMargins(
  supabase: SupabaseClient<Database>,
  month: MoneyMonth,
  fees: ClassFeeRow[],
): Promise<MarginPage> {
  const date = monthKeyToDate(month.key);
  const [items, splitRows] = await Promise.all([
    supabase.rpc("money_cost_items", { p_month: date }),
    supabase.from("cost_splits").select("source, shares").eq("month", date).is("replaced_at", null),
  ]);
  if (items.error) throw new Error(friendlyDbError(items.error));
  if (splitRows.error) throw new Error(friendlyDbError(splitRows.error));

  const splits: Record<string, Share[]> = {};
  for (const r of splitRows.data ?? []) {
    const shares = Array.isArray(r.shares) ? r.shares : [];
    splits[r.source] = shares.flatMap((s) =>
      s && typeof s === "object" && !Array.isArray(s) && typeof s.class_id === "string" && typeof s.bp === "number"
        ? [{ classId: s.class_id, bp: s.bp }]
        : [],
    );
  }

  const costs: MarginCost[] = [
    ...(items.data ?? []).map((i) => ({
      source: i.source,
      label: i.label,
      amount: Number(i.amount),
      classId: i.class_id,
    })),
    ...(month.staff > 0
      ? [
          {
            source: `staff:${month.key}`,
            label: "Staff pay",
            amount: month.staff,
            classId: null,
            estimate: !month.staffClosed,
          },
        ]
      : []),
  ];
  const names = new Map(fees.map((f) => [f.classId, `${f.batch} · ${f.name}`]));
  const report = buildClassMargins(
    month.classes.map((c) => ({ classId: c.classId, name: `${c.batch} · ${c.name}`, income: c.income })),
    costs,
    new Map(Object.entries(splits)),
    names,
  );
  return {
    report,
    classes: fees
      .filter((f) => f.isActive || month.classes.some((c) => c.classId === f.classId))
      .map((f) => ({
        id: f.classId,
        name: `${f.batch} · ${f.name}`,
      })),
    splits,
    costs,
    missing: month.classes.filter((c) => c.income === null).length,
  };
}
