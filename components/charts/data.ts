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

export type MirrorRow = {
  key: string;
  label: string;
  income: number;
  costs: number;
  profit: number;
  estimate: boolean;
};

/** Income above the line, costs hanging below it, profit as the line between. */
export function mirrorRows(months: MoneyMonth[]): MirrorRow[] {
  return months.map((m) => ({
    key: m.key,
    label: m.label,
    income: m.income,
    costs: -(m.staff + m.printing + m.postage + m.expenses),
    profit: m.profit,
    estimate: !m.staffClosed,
  }));
}

/** An axis that always includes zero, on round steps (1, 2, 5 × 10ⁿ), about five ticks. */
export function niceAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  if (max === min) return { domain: [0, 1], ticks: [0, 1] };
  const raw = (max - min) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t) + 0); // + 0 turns -0 into 0
  return { domain: [lo, hi], ticks };
}
