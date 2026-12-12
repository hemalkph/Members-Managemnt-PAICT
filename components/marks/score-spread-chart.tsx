"use client";

import { gradeFill, markText, plural } from "@/components/marks/parts";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { SpreadStep } from "@/lib/marks/results";
import { cn } from "@/lib/utils";

const TICKS = [0, 20, 40, 60, 80, 100];
/** 1, 2, 5, 10 and so on, so the side of the chart has at most five numbers. */
function sideStep(top: number) {
  for (let unit = 1; ; unit *= 10) for (const k of [1, 2, 5]) if (top <= k * unit * 4) return k * unit;
}

/**
 * Final marks in steps of 5, in the colour of their grade, with the pass mark and the average where they fall.
 * Each step is a button as tall as the chart, so a step with one student is as easy to press as one with twenty.
 */
export function ScoreSpreadChart({
  steps,
  passPercent,
  average,
  onPick,
}: {
  steps: SpreadStep[];
  passPercent: number;
  average: number | null;
  onPick: (step: SpreadStep) => void;
}) {
  const most = Math.max(1, ...steps.map((s) => s.ids.length));
  const every = sideStep(most);
  const top = Math.ceil(most / every) * every;
  const lines = Array.from({ length: top / every + 1 }, (_, i) => i * every);
  const total = steps.reduce((n, s) => n + s.ids.length, 0);

  return (
    <TooltipProvider>
      <figure aria-label="How the final marks spread" className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 gap-y-2">
        <div aria-hidden className="text-muted-foreground relative mt-10 font-mono text-xs tabular-nums">
          {lines.map((n) => (
            <span key={n} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(n / top) * 100}%` }}>
              {n}
            </span>
          ))}
        </div>
        <div className="relative h-64 pt-10">
          <div aria-hidden className="absolute inset-x-0 top-10 bottom-0">
            {lines.map((n) => (
              <span
                key={n}
                className="border-border/60 absolute inset-x-0 border-t"
                style={{ bottom: `${(n / top) * 100}%` }}
              />
            ))}
          </div>
          <div className="relative flex h-full">
            {steps.map((s) => {
              const bar = (
                <span
                  className={cn(
                    "mx-px block min-h-1 flex-1 rounded-t-sm transition-opacity group-hover:opacity-80",
                    gradeFill(s.grade),
                  )}
                  style={{ height: `${(s.ids.length / top) * 100}%` }}
                />
              );
              if (!s.ids.length) return <span key={s.from} className="flex-1" />;
              return (
                <Tooltip key={s.from}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => onPick(s)}
                      aria-label={`${s.from} to ${s.to}, grade ${s.grade}, ${plural(s.ids.length, "student")}`}
                      className="group focus-visible:ring-ring/50 flex h-full min-w-0 flex-1 items-end rounded-sm outline-none focus-visible:ring-[3px]"
                    >
                      {bar}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <span className="font-medium">{plural(s.ids.length, "student")}</span>
                    <span className="text-muted-foreground block">
                      {s.from} to {s.to}, grade {s.grade}, {Math.round((s.ids.length / total) * 100)}%
                    </span>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
          <Line at={passPercent} label={`Pass ${markText(passPercent)}`} dashed />
          {average !== null && <Line at={average} label={`Average ${average.toFixed(1)}`} low />}
        </div>
        <div aria-hidden className="text-muted-foreground relative col-start-2 h-4 font-mono text-xs tabular-nums">
          {TICKS.map((t) => (
            <span
              key={t}
              className={cn("absolute", t === 100 ? "-translate-x-full" : t > 0 && "-translate-x-1/2")}
              style={{ left: `${t}%` }}
            >
              {t}
            </span>
          ))}
        </div>
      </figure>
    </TooltipProvider>
  );
}

/** Each line has its own height for its words, so the two never cover each other. */
function Line({ at, label, dashed, low }: { at: number; label: string; dashed?: boolean; low?: boolean }) {
  return (
    <div
      className={cn(
        "border-foreground/60 pointer-events-none absolute bottom-0 border-l",
        dashed && "border-dashed",
        low ? "top-5" : "top-0",
      )}
      style={{ left: `${at}%` }}
    >
      <span className={cn("bg-card absolute top-0 px-1.5 text-xs whitespace-nowrap", at > 70 ? "right-0" : "left-0")}>
        {label}
      </span>
    </div>
  );
}
