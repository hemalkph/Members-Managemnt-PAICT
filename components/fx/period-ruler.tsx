import { todayISO } from "@/lib/core/month";
import { periodRuler } from "@/lib/core/period";
import { cn } from "@/lib/utils";

/** The pay month (11th to 10th) as a thin line, with a tick at today. Sits under a page title. */
export function PeriodRuler({ month, className }: { month: string; className?: string }) {
  const r = periodRuler(month, todayISO());
  const text =
    r.state === "before"
      ? `${r.firstLabel} → ${r.lastLabel} · starts ${r.firstLabel}`
      : r.state === "ended"
        ? `${r.firstLabel} → ${r.lastLabel} · ended ${r.lastLabel}`
        : `${r.firstLabel} → ${r.lastLabel} · day ${r.day} of ${r.days}`;
  return (
    <div className={cn("flex max-w-md items-center gap-3", className)}>
      <div className="bg-border relative h-0.5 flex-1 rounded-full" aria-hidden>
        <div className="bg-foreground/30 absolute inset-y-0 left-0 rounded-full" style={{ width: `${r.pct}%` }} />
        {r.state === "running" && (
          <span
            className="bg-primary absolute top-1/2 h-1.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${r.pct}%` }}
          />
        )}
      </div>
      <p className="text-muted-foreground shrink-0 text-xs tabular-nums">{text}</p>
    </div>
  );
}
