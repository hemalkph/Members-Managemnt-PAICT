import { shiftMonth } from "@/lib/core/month";
import type { MonthDeadline } from "@/lib/work/deadlines";

/** The deadline a member should see: last month's while it is still open, otherwise their work month's. */
export function pickDeadline({
  month,
  now,
  deadlines,
  closedMonths,
}: {
  month: string;
  now: string;
  deadlines: Map<string, MonthDeadline>;
  closedMonths: string[];
}): MonthDeadline | undefined {
  const previous = shiftMonth(now, -1);
  const prev = deadlines.get(previous);
  return month === now && prev?.deadline && !prev.passed && !closedMonths.includes(previous) ? prev : deadlines.get(month);
}
