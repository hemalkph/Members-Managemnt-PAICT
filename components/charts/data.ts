import type { MoneyMonth } from "@/lib/money/queries";

/** True when there is nothing worth drawing. */
export function allZero(values: number[]): boolean {
  return values.every((v) => !v);
}

/** Biggest first, ties by name; the first `limit` rows are shown, the rest wait behind "Show all". */
export function rankRows<T extends { label: string; value: number }>(rows: T[], limit = 8): { shown: T[]; rest: T[] } {
  const sorted = [...rows].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  return { shown: sorted.slice(0, limit), rest: sorted.slice(limit) };
}

export type MirrorRow = { key: string; label: string; income: number; costs: number; profit: number; estimate: boolean };

/** Income above the line, costs hanging below it, profit as the line between. */
export function mirrorRows(months: MoneyMonth[]): MirrorRow[] {
  return months.map((m) => ({
    key: m.key,
    label: m.label,
    income: m.income,
    costs: -(m.staff + m.printing + m.postage),
    profit: m.profit,
    estimate: !m.staffClosed,
  }));
}

/** An axis range that always includes zero, with 10% room at each end. */
export function yDomain(values: number[]): [number, number] {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  return [Math.round(min * 1.1), Math.round(max * 1.1)];
}
