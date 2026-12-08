"use client";

import { motion, useReducedMotion } from "motion/react";
import Counter from "@/components/reactbits/counter";
import { cn } from "@/lib/utils";

/** Days gone run from teal at the start of the month to full blue at today. */
const ramp = (t: number) => ({
  background: `color-mix(in oklch, var(--primary) ${Math.round(t * 100)}%, var(--chart-2))`,
  opacity: 0.45 + 0.55 * t,
});

/**
 * The pay month as one tick per day: days gone fill from teal to blue, getting stronger towards today,
 * today stands tallest with a soft halo, and the 1st of the new month is marked like a ruler.
 */
export function PeriodRulerTrack({
  ticks,
  day,
  days,
  state,
  firstLabel,
  lastLabel,
  className,
}: {
  ticks: { label: string; newMonth: string | null }[];
  day: number;
  days: number;
  state: "before" | "running" | "ended";
  firstLabel: string;
  lastLabel: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const today = state === "running" ? day - 1 : -1;
  const left = days - day;
  const monthStart = ticks.findIndex((t) => t.newMonth);

  return (
    <div className={cn("w-full max-w-md space-y-2", className)}>
      <div className="flex items-center justify-between gap-3 text-sm">
        {state === "running" ? (
          <p className="inline-flex items-center gap-1 font-medium">
            Day <Counter value={day} height={20} className="text-primary font-mono" /> of {days}
          </p>
        ) : (
          <p className="font-medium">{state === "before" ? `Starts ${firstLabel}` : `Ended ${lastLabel}`}</p>
        )}
        {state === "running" && (
          <p className="text-muted-foreground text-xs tabular-nums">
            {left === 0 ? "Last day" : left === 1 ? "1 day left" : `${left} days left`}
          </p>
        )}
      </div>

      <div className="flex h-6 items-end justify-between" role="img" aria-label={`Pay month ${firstLabel} to ${lastLabel}`}>
        {ticks.map((t, i) => {
          const gone = state === "ended" || (state === "running" && i < today);
          const isToday = i === today;
          return (
            <motion.span
              key={t.label}
              title={t.label}
              initial={reduceMotion ? false : { scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: reduceMotion ? 0 : i * 0.014, type: "spring", stiffness: 380, damping: 26 }}
              className={cn(
                "relative w-[3px] shrink-0 origin-bottom rounded-full transition-colors",
                isToday ? "bg-primary h-6 w-1" : t.newMonth ? "h-4" : "h-3",
                !isToday && !gone && "bg-foreground/12",
              )}
              style={gone && !isToday ? ramp((i + 1) / Math.max(day, 1)) : undefined}
            >
              {isToday && (
                <span className="bg-primary/30 absolute -inset-x-1 -inset-y-1 rounded-full motion-safe:animate-pulse" />
              )}
            </motion.span>
          );
        })}
      </div>

      <div className="text-muted-foreground relative flex justify-between text-[11px] tabular-nums">
        <span>{firstLabel}</span>
        {monthStart > 2 && monthStart < ticks.length - 3 && (
          <span
            className="absolute -translate-x-1/2"
            style={{ left: `${(monthStart / (ticks.length - 1)) * 100}%` }}
          >
            1 {ticks[monthStart].newMonth}
          </span>
        )}
        <span>{lastLabel}</span>
      </div>
    </div>
  );
}
