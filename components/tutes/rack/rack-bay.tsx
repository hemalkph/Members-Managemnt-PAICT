"use client";

import { memo } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/animate-ui/components/radix/tooltip";
import { BookletEmblem, VERDICT_TEXT_CLASS } from "@/components/tutes/booklet-emblem";
import { BinTag } from "@/components/tutes/rack/bin-tag";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { leftThisMonth, shelfVerdict } from "@/lib/tutes/helpers";
import { stackMetrics } from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

// Paper edges stay paper-coloured in both themes; a faint warm grey so a tall stack reads as sheets.
const LAYER =
  "h-[5px] w-[68px] rounded-[2px] border border-stone-300 bg-stone-50 dark:border-stone-500/60 dark:bg-stone-300";

/**
 * One rack bay: the paper stack (one layer per 25 copies), the cover resting on top, a band round the copies
 * held for Speed Post, a dashed ghost for copies at the press, and the bin tag on the shelf lip.
 */
type RackBayProps = {
  row: TuteStockRow;
  held: number;
  coverUrl: string | null;
  selected: boolean;
  /** Settle delay in seconds; null skips the settle (too many bays, or nothing to animate). */
  delay: number | null;
  layoutOn: boolean;
  /** Pile area height in px, the same for every bay on a shelf (see `bayHeight`), so short shelves stay compact. */
  height: number;
  onSelect: (row: TuteStockRow) => void;
};

/**
 * Every save ends in a router refresh that rebuilds each row object, so plain memo would redraw all 70 bays.
 * Compare the row's own values instead (its class lists are only used for grouping, a level up).
 */
export function bayPropsEqual(a: RackBayProps, b: RackBayProps): boolean {
  for (const k of Object.keys(b) as (keyof RackBayProps)[]) {
    if (k !== "row" && a[k] !== b[k]) return false;
  }
  if (a.row === b.row) return true;
  for (const k of Object.keys(b.row) as (keyof TuteStockRow)[]) {
    const x = a.row[k];
    if (typeof x !== "object" && x !== b.row[k]) return false;
  }
  return true;
}

export const RackBay = memo(function RackBay({
  row,
  held,
  coverUrl,
  selected,
  delay,
  layoutOn,
  height,
  onSelect,
}: RackBayProps) {
  const reduce = useReducedMotion();
  const canHover = useMediaQuery("(hover: hover)");
  const verdict = shelfVerdict(row);
  const m = stackMetrics(row, held);
  const counted = m.kind !== "uncounted";

  const bay = (
    <motion.button
      type="button"
      data-bay={row.tute_id}
      aria-pressed={selected}
      aria-label={`${row.name}, ${counted ? row.on_hand : "?"} on hand, ${verdict.label}`}
      onClick={() => onSelect(row)}
      layoutId={layoutOn ? row.tute_id : undefined}
      initial={delay !== null && !reduce ? { opacity: 0, y: -8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={tween("move", delay ?? 0)}
      className="group flex w-28 shrink-0 scroll-mt-40 snap-start flex-col items-center outline-none"
    >
      {/* The pile lifts off the shelf on hover and focus; the bin tag stays on the lip. */}
      <span
        className={cn(
          // Tailwind 4 lifts with the translate property, so the lift is gated on motion-safe rather than reset.
          "flex w-full flex-col items-center justify-end px-2 transition-[translate] duration-200",
          "motion-safe:group-hover:-translate-y-1.5 motion-safe:group-focus-visible:-translate-y-1.5",
          selected && "motion-safe:-translate-y-1.5",
        )}
        style={{ height }}
      >
        {m.pressLayers > 0 && (
          <span className="mb-1 flex items-end gap-1" aria-hidden>
            <span className="flex flex-col gap-px">
              {Array.from({ length: m.pressLayers }, (_, i) => (
                <span key={i} className="border-primary/50 h-[5px] w-[68px] rounded-[2px] border border-dashed" />
              ))}
            </span>
            <span className="text-primary font-mono text-[11px] leading-none">+{row.in_print}</span>
          </span>
        )}

        {m.kind === "uncounted" ? (
          <span className="text-muted-foreground flex h-20 w-16 items-center justify-center rounded-md border border-dashed font-mono text-lg">
            ?
          </span>
        ) : m.kind === "empty" ? (
          <span
            className={cn(
              "flex h-20 w-16 items-center justify-center rounded-md border border-dashed border-current/40 px-1 text-center text-[11px] leading-tight",
              VERDICT_TEXT_CLASS[verdict.tone],
            )}
          >
            {verdict.label}
          </span>
        ) : (
          <>
            <motion.span layout={reduce ? false : "position"} transition={tween("move")} className="relative z-10">
              <BookletEmblem name={row.name} code={row.code} coverUrl={coverUrl} size="lg" glare />
            </motion.span>
            <span
              className={cn(
                "relative flex flex-col-reverse gap-px pt-px transition-shadow duration-200",
                "shadow-[0_6px_10px_-8px_rgb(15_23_42/0.35)] group-hover:shadow-[0_12px_16px_-10px_rgb(15_23_42/0.45)]",
              )}
            >
              <AnimatePresence initial={false}>
                {Array.from({ length: m.layers }, (_, i) => (
                  <motion.span
                    key={i}
                    initial={{ scaleY: 0, opacity: 0 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    exit={{ scaleY: 0, opacity: 0 }}
                    transition={tween("move")}
                    style={{ originY: 1 }}
                    className={cn(LAYER, i % 2 === 1 && "translate-x-px")}
                  />
                ))}
              </AnimatePresence>
              {m.heldLayers > 0 && (
                <span
                  aria-hidden
                  className="bg-primary/15 border-primary/60 absolute inset-x-[-2px] bottom-0 rounded-[2px] border-y"
                  style={{ height: m.heldLayers * 6 }}
                />
              )}
            </span>
          </>
        )}
      </span>

      <span className="flex h-9 w-full items-center justify-center px-1.5">
        <BinTag
          code={row.code}
          count={counted ? row.on_hand : null}
          tone={verdict.tone}
          selected={selected}
          className="group-focus-visible:ring-ring/50 group-focus-visible:ring-2"
        />
      </span>
    </motion.button>
  );

  // The tooltip always wraps the bay so server and client render the same tree; only touch screens skip the card.
  const needed = leftThisMonth(row) + row.need_next;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{bay}</TooltipTrigger>
      {canHover && (
        <TooltipContent side="top" className="grid gap-1">
          <span className="text-foreground text-sm font-medium">{row.name}</span>
          <span className="text-muted-foreground font-mono tabular-nums">
            {counted ? row.on_hand : "?"} on hand, {needed} needed
          </span>
          {held > 0 && <span className="text-muted-foreground tabular-nums">{held} held for Speed Post</span>}
          {row.in_print > 0 && <span className="text-muted-foreground tabular-nums">{row.in_print} at the press</span>}
          <span className={VERDICT_TEXT_CLASS[verdict.tone]}>{verdict.label}</span>
        </TooltipContent>
      )}
    </Tooltip>
  );
}, bayPropsEqual);
