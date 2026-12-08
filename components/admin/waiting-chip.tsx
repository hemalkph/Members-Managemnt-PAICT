import { isOverLimit, waitingHours, waitingText } from "@/lib/review/waiting";

/** "Waiting 30 h" on pending work, shown only once it is over the review limit. */
export function WaitingChip({ since, limitHours, nowMs }: { since: string; limitHours: number; nowMs: number }) {
  const hours = waitingHours(since, nowMs);
  if (!isOverLimit(hours, limitHours)) return null;
  return (
    <span
      className="text-xs text-amber-700 tabular-nums dark:text-amber-300"
      title={`Reviews should be done within ${limitHours} h`}
    >
      {waitingText(hours)}
    </span>
  );
}
