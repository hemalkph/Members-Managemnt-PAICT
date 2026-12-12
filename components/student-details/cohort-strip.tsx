"use client";

import { motion } from "motion/react";
import { StripedPattern } from "@/components/magicui/striped-pattern";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import type { CohortCount } from "@/lib/marks/details-queries";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const COLOURS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** One bar for everyone, split by exam year. The hatched part of each year has no student ID yet. */
export function CohortStrip({
  cohorts,
  year,
  checking,
  onYear,
  onToCheck,
}: {
  cohorts: CohortCount[];
  year: number | null;
  /** Only the students to check are listed. */
  checking: boolean;
  onYear: (year: number | null) => void;
  onToCheck: () => void;
}) {
  const toCheck = cohorts.reduce((n, c) => n + c.toCheck, 0);
  return (
    <section aria-label="Students by exam year" className="bg-card space-y-3 rounded-xl border p-4">
      <motion.div
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={tween("sheet")}
        className="flex h-4 gap-1"
      >
        {cohorts.map((c, i) => (
          <div
            key={c.year}
            style={{ flexGrow: c.students, color: COLOURS[i % COLOURS.length] }}
            className={cn(
              "flex min-w-2 basis-0 overflow-hidden rounded-sm transition-opacity",
              year !== null && year !== c.year && "opacity-35",
            )}
          >
            <div style={{ flexGrow: c.students - c.noId }} className="basis-0 bg-current" />
            <div style={{ flexGrow: c.noId }} className="relative basis-0 overflow-hidden">
              <span className="absolute inset-0 bg-current opacity-15" />
              <StripedPattern />
            </div>
          </div>
        ))}
      </motion.div>
      <div className="flex flex-wrap items-center gap-2">
        {cohorts.map((c, i) => (
          <button
            key={c.year}
            type="button"
            aria-pressed={year === c.year}
            onClick={() => onYear(year === c.year ? null : c.year)}
            className="hover:bg-accent aria-pressed:border-border aria-pressed:bg-muted focus-visible:ring-ring/50 flex min-h-9 items-center gap-2 rounded-lg border border-transparent px-2 text-left text-sm transition-colors outline-none focus-visible:ring-[3px]"
          >
            <span className="size-2.5 rounded-xs" style={{ background: COLOURS[i % COLOURS.length] }} />
            <span className="font-medium">{c.year} A/L</span>
            <SlidingNumber number={c.students} />
            {c.noId > 0 && (
              <span className="text-muted-foreground text-xs">
                <span className="font-mono tabular-nums">{c.noId.toLocaleString("en-US")}</span> no ID
              </span>
            )}
          </button>
        ))}
        {toCheck > 0 && (
          <button
            type="button"
            aria-pressed={checking}
            onClick={onToCheck}
            className="bg-warning/15 hover:bg-warning/25 aria-pressed:border-warning focus-visible:ring-ring/50 ml-auto flex min-h-9 items-center gap-2 rounded-lg border border-transparent px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]"
          >
            <SlidingNumber number={toCheck} /> To check
          </button>
        )}
      </div>
    </section>
  );
}
