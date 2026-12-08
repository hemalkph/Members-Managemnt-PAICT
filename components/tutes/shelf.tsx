"use client";

import { motion, useReducedMotion } from "motion/react";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { fillRatio } from "@/lib/tutes/desk";
import { shelfVerdict, type ShelfVerdictTone } from "@/lib/tutes/helpers";
import { DURATION, EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

const FILL: Record<ShelfVerdictTone, string> = {
  destructive: "bg-destructive/30",
  warning: "bg-warning/40",
  success: "bg-success/30",
  info: "bg-primary/25",
  muted: "bg-muted-foreground/15",
};

/**
 * The booklets in use this month and next, standing on one shelf. The tint behind each booklet rises to how
 * much of what is still needed is on the shelf, coloured by its verdict. Click one to open it.
 */
export function Shelf({
  rows,
  coverUrls,
  selected,
  onSelect,
  className,
}: {
  rows: TuteStockRow[];
  coverUrls: Record<string, string | null>;
  selected: string | null;
  onSelect: (row: TuteStockRow) => void;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const shown = rows.filter((r) => r.is_active && r.status !== "not_scheduled");

  if (shown.length === 0) {
    return (
      <div className={cn("text-muted-foreground grid h-36 place-items-center text-sm", className)}>
        No booklets scheduled this month or next
      </div>
    );
  }

  return (
    <ul className={cn("flex gap-3 overflow-x-auto pb-1", className)} aria-label="Shelf">
      {shown.map((r, i) => {
        const verdict = shelfVerdict(r);
        const ratio = fillRatio(r);
        const active = selected === r.tute_id;
        return (
          <li key={r.tute_id} className="shrink-0">
            <button
              type="button"
              onClick={() => onSelect(r)}
              aria-pressed={active}
              aria-label={`${r.name}, ${verdict.label}`}
              title={`${r.name} · ${verdict.label}`}
              className={cn(
                "focus-visible:ring-ring/50 hover:bg-muted relative isolate flex w-20 flex-col items-center gap-1.5 rounded-lg px-1 pt-2 pb-1.5 transition-colors outline-none focus-visible:ring-[3px]",
                active && "bg-muted",
              )}
            >
              <span className="relative flex h-24 w-12 items-end justify-center overflow-hidden rounded-md">
                <motion.span
                  aria-hidden
                  className={cn("absolute inset-0 -z-10 origin-bottom rounded-md", FILL[verdict.tone])}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: ratio }}
                  transition={{ duration: DURATION.number, ease: EASE, delay: Math.min(i, 12) * 0.025 }}
                />
                <BookletEmblem name={r.name} code={r.code} coverUrl={coverUrls[r.tute_id] ?? null} className="mb-1" />
              </span>
              {r.status === "not_counted" ? (
                <span className="text-muted-foreground text-xs">Not counted</span>
              ) : (
                <span className="text-muted-foreground font-mono text-xs tabular-nums">{r.on_hand}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
