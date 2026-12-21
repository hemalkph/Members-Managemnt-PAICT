"use client";

// Pattern from Kibo UI, Calendar (https://www.kibo-ui.com/components/calendar), MIT, listed on 21st.dev.
// Rewritten: a plain month grid that starts on Monday. Each day shows what the caller renders for it.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The days shown for a month ("YYYY-MM"): whole weeks from Monday, padded with the next and previous month. */
export function monthGridDays(month: string): string[] {
  const first = Date.parse(`${month}-01T00:00:00Z`);
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const [y, m] = month.split("-").map(Number);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks = Math.ceil((lead + length) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => iso(first + (i - lead) * DAY));
}

export function CalendarGrid({
  month,
  today,
  selected,
  onSelect,
  renderDay,
  className,
}: {
  month: string;
  today: string;
  selected: string | null;
  onSelect: (day: string) => void;
  renderDay: (day: string) => ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("bg-card overflow-hidden rounded-xl border", className)}>
      <div className="text-muted-foreground grid grid-cols-7 border-b text-center text-xs">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-2">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {monthGridDays(month).map((day, i) => {
          const inMonth = day.startsWith(month);
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelect(day)}
              aria-pressed={selected === day}
              aria-label={day}
              className={cn(
                "focus-visible:ring-ring/50 flex min-h-16 min-w-0 flex-col items-stretch gap-1 border-t p-1.5 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset sm:min-h-24 sm:p-2",
                i % 7 !== 0 && "border-l",
                i < 7 && "border-t-0",
                inMonth ? "hover:bg-muted/50" : "text-muted-foreground/60 bg-muted/20",
                selected === day && "bg-primary/5",
              )}
            >
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full font-mono text-xs tabular-nums",
                  day === today && "bg-primary text-primary-foreground",
                )}
              >
                {Number(day.slice(8))}
              </span>
              {renderDay(day)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
