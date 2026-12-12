"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { RackBay } from "@/components/tutes/rack/rack-bay";
import { WINDOW_ROW_LIMIT, rowLayoutAllowed, tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import {
  bayHeight,
  settleDelay,
  shelfCopies,
  stackMetrics,
  type RackDensity,
  type RackShelfData,
} from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

/**
 * One 3D studio rack shelf: label and live copy count, recessed Nano Banana 3D bay wall,
 * 64px oak/graphite 3D shelf deck with brushed aluminum rail bolted into the steel uprights,
 * and horizontally scrollable bays.
 */
export function RackShelf({
  shelf,
  held,
  coverUrls,
  selectedId,
  startIndex,
  total,
  density = "comfort",
  canDrag = false,
  onSelect,
  onDragStartBay,
  onDragEndBay,
  onDropOnShelf,
  onDropOnBay,
}: {
  shelf: RackShelfData;
  held: Record<string, number>;
  coverUrls: Record<string, string | null>;
  selectedId: string | null;
  /** Position of this shelf's first bay on the whole rack, for the stagger. */
  startIndex: number;
  /** Bays shown on the whole rack. */
  total: number;
  density?: RackDensity;
  /** Enables dragging bays onto this shelf (active in "Shelf places" mode for editors). */
  canDrag?: boolean;
  onSelect: (row: TuteStockRow) => void;
  onDragStartBay?: (tuteId: string) => void;
  onDragEndBay?: () => void;
  onDropOnShelf?: (draggedTuteId: string, shelfKey: string) => void;
  onDropOnBay?: (draggedTuteId: string, targetTuteId: string, shelfKey: string) => void;
}) {
  const reduce = useReducedMotion();
  const [dragOver, setDragOver] = useState(false);
  const copies = shelfCopies(shelf.rows);
  const layoutOn = rowLayoutAllowed(total);
  const n = shelf.rows.length;
  // Ensure shelves with uncounted stacks reserve height for the 3-layer frosted placeholder stack.
  const height = bayHeight(
    shelf.rows.map((r) => {
      const m = stackMetrics(r, held[r.tute_id] ?? 0);
      return m.kind === "uncounted" ? { layers: 3, pressLayers: m.pressLayers } : m;
    }),
    density,
  );
  const deferDraw = total > WINDOW_ROW_LIMIT && startIndex > 0;

  return (
    <motion.section
      id={`rack-shelf-${encodeURIComponent(shelf.key)}`}
      initial={reduce || settleDelay(startIndex, total) === null ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={tween("sheet", settleDelay(startIndex, total) ?? 0)}
      className={cn(
        "scroll-mt-36 space-y-1.5",
        deferDraw && "[contain-intrinsic-size:auto_none_auto_260px] [content-visibility:auto]",
      )}
      aria-label={shelf.title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3">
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
      </div>

      {/* Shelf bay sits flush between the left and right steel rack uprights (zero floating gap). */}
      <div
        onDragOver={(e) => {
          if (!canDrag) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (!canDrag) return;
          e.preventDefault();
          setDragOver(false);
          const dragged = e.dataTransfer?.getData("text/plain");
          if (dragged) onDropOnShelf?.(dragged, shelf.key);
        }}
        className={cn(
          "rack-back relative overflow-hidden border-y border-foreground/8 transition-shadow dark:border-white/8",
          dragOver && "ring-primary/60 ring-2",
        )}
      >
        {/* Nano Banana 3D recessed studio bay backwall (instant <img> layers, Light + Dark). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP rack texture */}
        <img
          src="/rack/bay-light.webp"
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="async"
          className="pointer-events-none absolute inset-0 size-full object-fill select-none dark:hidden"
        />
        {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP rack texture */}
        <img
          src="/rack/bay-dark.webp"
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="async"
          className="pointer-events-none absolute inset-0 hidden size-full object-fill select-none dark:block"
        />

        {/* Subtle metallic mounting brackets pinning the shelf plank into the steel uprights. */}
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-10 left-0 z-10 h-5 w-1.5 rounded-r-xs bg-slate-500/45 dark:bg-slate-300/25"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute right-0 bottom-10 z-10 h-5 w-1.5 rounded-l-xs bg-slate-500/45 dark:bg-slate-300/25"
        />

        <motion.div layoutScroll className="rack-scroll relative snap-x snap-mandatory overflow-x-auto">
          <div className="relative w-max min-w-full pt-4">
            {/* 64px (h-16) Nano Banana 3D studio shelf deck: top 28px oak/graphite surface + bottom 36px aluminum bin rail. */}
            <div
              aria-hidden
              className="rack-plank pointer-events-none absolute inset-x-0 bottom-0 h-16 overflow-hidden"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP rack texture */}
              <img
                src="/rack/deck-light.webp"
                alt=""
                draggable={false}
                decoding="async"
                className="size-full object-fill select-none dark:hidden"
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- Local static WebP rack texture */}
              <img
                src="/rack/deck-dark.webp"
                alt=""
                draggable={false}
                decoding="async"
                className="hidden size-full object-fill select-none dark:block"
              />
            </div>

            <ul className="relative flex px-2">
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
                    density={density}
                    canDrag={canDrag}
                    onSelect={onSelect}
                    onDragStartBay={onDragStartBay}
                    onDragEndBay={onDragEndBay}
                    onDropOnBay={onDropOnBay ? (dragged, target) => onDropOnBay(dragged, target, shelf.key) : undefined}
                  />
                </li>
              ))}
            </ul>
          </div>
        </motion.div>
      </div>
    </motion.section>
  );
}
