import { todayISO } from "@/lib/core/month";
import { periodRuler, periodTicks } from "@/lib/core/period";
import { PeriodRulerTrack } from "./period-ruler-track";

/** The pay month (11th to 10th) as a row of day ticks with today marked. Sits under a page title. */
export function PeriodRuler({ month, className }: { month: string; className?: string }) {
  const r = periodRuler(month, todayISO());
  return (
    <PeriodRulerTrack
      ticks={periodTicks(month)}
      day={r.day}
      days={r.days}
      state={r.state}
      firstLabel={r.firstLabel}
      lastLabel={r.lastLabel}
      className={className}
    />
  );
}
