"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { RackBay } from "@/components/tutes/rack/rack-bay";
import { rowLayoutAllowed, tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { bayHeight, stackMetrics, settleDelay, type RackShelfData } from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

/** One rack shelf: its label and totals, then the bays standing on a plank that scrolls sideways on its own. */
export function RackShelf({
  shelf,
  held,
  coverUrls,
  selectedId,
  startIndex,
  total,
  onSelect,
  action,
}: {
  shelf: RackShelfData;
  held: Record<string, number>;
  coverUrls: Record<string, string | null>;
  selectedId: string | null;
  /** Position of this shelf's first bay on the whole rack, for the stagger. */
  startIndex: number;
  /** Bays shown on the whole rack. */
  total: number;
  onSelect: (row: TuteStockRow) => void;
  action?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const copies = shelf.rows.reduce((sum, r) => sum + Math.max(0, r.on_hand), 0);
  const layoutOn = rowLayoutAllowed(total);
  const n = shelf.rows.length;
  const height = bayHeight(shelf.rows.map((r) => stackMetrics(r, held[r.tute_id] ?? 0)));

  return (
    <motion.section
      initial={reduce || settleDelay(startIndex, total) === null ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={tween("sheet", settleDelay(startIndex, total) ?? 0)}
      className="space-y-2 [contain-intrinsic-size:auto_260px] [content-visibility:auto]"
      aria-label={shelf.title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2">
          {shelf.dotClass && <span className={cn("size-2 shrink-0 rounded-full", shelf.dotClass)} />}
          <h3 className="truncate text-sm font-medium">{shelf.title}</h3>
          <span className="text-muted-foreground text-xs tabular-nums">
            {n} booklet{n === 1 ? "" : "s"}
          </span>
          <span className="text-muted-foreground inline-flex items-baseline gap-1 font-mono text-xs">
            <SlidingNumber number={copies} /> copies
          </span>
        </div>
        {action}
      </div>

      <motion.div layoutScroll className="rack-back snap-x snap-mandatory overflow-x-auto rounded-t-lg">
        <div className="relative w-max min-w-full pt-3">
          <div aria-hidden className="rack-plank absolute inset-x-0 bottom-0 h-9 rounded-b-md" />
          <ul className="relative flex">
            {shelf.rows.map((r, i) => (
              <li key={r.tute_id} className="flex">
                <RackBay
                  row={r}
                  held={held[r.tute_id] ?? 0}
                  coverUrl={coverUrls[r.tute_id] ?? null}
                  selected={selectedId === r.tute_id}
                  delay={settleDelay(startIndex + i, total)}
                  layoutOn={layoutOn}
                  height={height}
                  onSelect={onSelect}
                />
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    </motion.section>
  );
}
