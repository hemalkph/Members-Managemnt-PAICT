import { dateInColombo, periodDays } from "@/lib/core/month";

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Work logged per Colombo day of a pay month, from its first day up to today, with a running total. */
export function loggedByDay(
  rows: { created_at: string }[],
  month: string,
  todayIso: string,
): { date: string; count: number; total: number }[] {
  const { first, last } = periodDays(month);
  const end = todayIso < last ? todayIso : last;
  const perDay = new Map<string, number>();
  for (const r of rows) {
    const d = dateInColombo(r.created_at);
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const days: { date: string; count: number; total: number }[] = [];
  let total = 0;
  for (let d = first; d <= end; d = nextDay(d)) {
    const count = perDay.get(d) ?? 0;
    total += count;
    days.push({ date: d, count, total });
  }
  return days;
}
