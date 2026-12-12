"use client";

import { memo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/animate-ui/components/radix/tooltip";
import { BookletEmblem, VERDICT_TEXT_CLASS } from "@/components/tutes/booklet-emblem";
import { BinTag } from "@/components/tutes/rack/bin-tag";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { leftThisMonth, shelfVerdict } from "@/lib/tutes/helpers";
import { stackMetrics, type RackDensity } from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

// Paper edges stay paper-coloured in both themes: warm front edge + shaded 3D right return.
const LAYER_FRONT = "rounded-[2px] border border-stone-300 bg-stone-50 dark:border-stone-500/70 dark:bg-stone-200";
const LAYER_SIDE =
  "pointer-events-none absolute top-0 left-full h-full w-[7px] origin-left -skew-y-[32deg] rounded-r-[2px] border-y border-r border-stone-300/90 bg-stone-200 dark:border-stone-500/70 dark:bg-stone-400";

const UNCOUNTED_FRONT =
  "rounded-[2px] border border-dashed border-foreground/20 bg-background/55 dark:border-white/20 dark:bg-white/8";
const UNCOUNTED_SIDE =
  "pointer-events-none absolute top-0 left-full h-full w-[7px] origin-left -skew-y-[32deg] rounded-r-[2px] border-y border-r border-dashed border-foreground/15 bg-background/35 dark:border-white/15 dark:bg-white/5";

/**
 * One 3D rack bay: a grounded contact shadow on the 3D oak/graphite deck, the booklet's real cover/emblem
 * atop a 3D extruded paper stack (or frosted uncounted stack / recessed empty bay outline), Speed Post band,
 * centered press ghost above, and clip-on bin tag seated on the brushed-aluminum front rail.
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
  density?: RackDensity;
  /** True when the bay can be dragged between physical shelves in "Shelf places" view. */
  canDrag?: boolean;
  onSelect: (row: TuteStockRow) => void;
  onDragStartBay?: (tuteId: string) => void;
  onDragEndBay?: () => void;
  onDropOnBay?: (draggedTuteId: string, targetTuteId: string) => void;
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
    if ((x === null || typeof x !== "object") && x !== b.row[k]) return false;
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
  density = "comfort",
  canDrag = false,
  onSelect,
  onDragStartBay,
  onDragEndBay,
  onDropOnBay,
}: RackBayProps) {
  const reduce = useReducedMotion();
  const canHover = useMediaQuery("(hover: hover)");
  const [dragging, setDragging] = useState(false);
  const [dropTarget, setDropTarget] = useState(false);
  const verdict = shelfVerdict(row);
  const m = stackMetrics(row, held);
  const counted = m.kind !== "uncounted";
  const compact = density === "compact";

  const layerH = compact ? "h-[3px]" : "h-[5px]";
  const layerW = compact ? "w-[56px]" : "w-[68px]";
  const layerStep = compact ? 4 : 6;
  const coverSize = compact ? "sm" : "lg";

  const bay = (
    <motion.button
      type="button"
      data-bay={row.tute_id}
      aria-pressed={selected}
      aria-label={`${row.name}, ${counted ? row.on_hand : "?"} on hand, ${verdict.label}`}
      onClick={() => onSelect(row)}
      draggable={canDrag}
      onDragStart={(e) => {
        if (!canDrag) return;
        const dt = (e as unknown as React.DragEvent).dataTransfer;
        dt?.setData("text/plain", row.tute_id);
        if (dt) dt.effectAllowed = "move";
        setDragging(true);
        onDragStartBay?.(row.tute_id);
      }}
      onDragEnd={() => {
        setDragging(false);
        setDropTarget(false);
        onDragEndBay?.();
      }}
      onDragOver={(e) => {
        if (!canDrag) return;
        e.preventDefault();
        setDropTarget(true);
      }}
      onDragLeave={() => setDropTarget(false)}
      onDrop={(e) => {
        if (!canDrag) return;
        e.preventDefault();
        e.stopPropagation();
        setDropTarget(false);
        const dragged = e.dataTransfer?.getData("text/plain");
        if (dragged && dragged !== row.tute_id) onDropOnBay?.(dragged, row.tute_id);
      }}
      layoutId={layoutOn && !reduce ? row.tute_id : undefined}
      initial={delay !== null && !reduce ? { opacity: 0, y: -8 } : false}
      animate={{ opacity: dragging ? 0.45 : 1, y: 0 }}
      transition={tween("move", delay ?? 0)}
      className={cn(
        "group relative flex shrink-0 scroll-mt-40 snap-start flex-col items-center outline-none",
        // Keep compact bays wide enough that 7-character codes (e.g. 2023NWP, 28TTQB) never clip on the bin tag.
        compact ? "w-28" : "w-36",
        canDrag && "cursor-grab active:cursor-grabbing",
        dropTarget &&
          "before:bg-primary/60 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full",
      )}
    >
      {/* Pile area: rests directly on the 28px angled oak/graphite surface of the 3D shelf deck. */}
      <span className="relative flex w-full flex-col items-center justify-end px-2 pb-3" style={{ height }}>
        {/* Grounded contact shadow resting on the 3D shelf deck (softens as the booklet lifts). */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute bottom-1.5 rounded-full bg-slate-950/24 blur-[3px] transition-opacity duration-200 dark:bg-black/70",
            compact ? "h-1.5 w-16" : "h-2 w-20",
            m.kind === "empty" && "opacity-35",
            "group-hover:opacity-55 group-focus-visible:opacity-55",
            selected && "opacity-55",
          )}
        />

        {/* Lifted 3D stack unit: glides smoothly off the shelf on hover, focus, or active selection. */}
        <span
          className={cn(
            // Tailwind 4 lifts with the translate property, so the lift is gated on motion-safe rather than reset.
            "relative flex flex-col items-center justify-end transition-[translate] duration-200",
            "motion-safe:group-hover:-translate-y-1.5 motion-safe:group-focus-visible:-translate-y-1.5",
            selected && "motion-safe:-translate-y-1.5",
          )}
        >
          {m.pressLayers > 0 && (
            <span className="mb-1 flex flex-col items-center gap-0.5" aria-hidden>
              <span className="text-primary font-mono text-[11px] leading-none tabular-nums">+{row.in_print}</span>
              <span className="relative flex flex-col gap-px">
                {Array.from({ length: m.pressLayers }, (_, i) => (
                  <span
                    key={i}
                    className={cn("border-primary/50 rounded-[2px] border border-dashed", layerH, layerW)}
                  />
                ))}
              </span>
            </span>
          )}

          {m.kind === "uncounted" ? (
            /* Booklets are on the shelf but not counted yet: show the real cover on a frosted 3D placeholder stack. */
            <>
              <span className="relative z-10 rounded-md shadow-[4px_3px_0_rgb(15_23_42/0.09)] dark:shadow-[4px_3px_0_rgb(0_0_0/0.45)]">
                <BookletEmblem
                  name={row.name}
                  code={row.code}
                  coverUrl={coverUrl}
                  paperReady={row.paper_ready}
                  size={coverSize}
                  glare
                />
                <span
                  aria-hidden
                  className="bg-background text-muted-foreground border-border absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full border font-mono text-[10px] shadow-xs"
                >
                  ?
                </span>
              </span>
              <span aria-hidden className="relative flex flex-col-reverse gap-px pt-px">
                {Array.from({ length: 3 }, (_, i) => (
                  <span key={i} className={cn("relative block", UNCOUNTED_FRONT, layerH, layerW)}>
                    <span className={UNCOUNTED_SIDE} />
                  </span>
                ))}
              </span>
            </>
          ) : m.kind === "empty" ? (
            /* Empty bay (0 copies): keep the booklet identifiable via a muted ghost cover inside a dashed bay slot. */
            <span className="relative flex flex-col items-center">
              <span className="border-foreground/20 bg-background/35 relative rounded-lg border border-dashed p-1 dark:border-white/18 dark:bg-black/20">
                <BookletEmblem
                  name={row.name}
                  code={row.code}
                  coverUrl={coverUrl}
                  size={coverSize}
                  className="opacity-55 saturate-50"
                />
                <span
                  className={cn(
                    "bg-background/92 border-border absolute inset-x-0.5 bottom-0.5 truncate rounded px-1 py-0.5 text-center text-[9.5px] leading-none font-medium shadow-xs",
                    VERDICT_TEXT_CLASS[verdict.tone],
                  )}
                >
                  {row.status === "not_scheduled" ? "0 on shelf" : verdict.label}
                </span>
              </span>
            </span>
          ) : (
            /* Loaded physical stack: display cover resting atop 3D extruded paper layers. */
            <>
              <motion.span
                layout={reduce ? false : "position"}
                transition={tween("move")}
                className="relative z-10 rounded-md shadow-[4px_3px_0_rgb(15_23_42/0.11)] dark:shadow-[4px_3px_0_rgb(0_0_0/0.5)]"
              >
                <BookletEmblem
                  name={row.name}
                  code={row.code}
                  coverUrl={coverUrl}
                  paperReady={row.paper_ready}
                  size={coverSize}
                  glare
                />
              </motion.span>
              <span className="relative flex flex-col-reverse gap-px pt-px">
                <AnimatePresence initial={false}>
                  {Array.from({ length: m.layers }, (_, i) => (
                    <motion.span
                      key={i}
                      initial={{ scaleY: 0, opacity: 0 }}
                      animate={{ scaleY: 1, opacity: 1 }}
                      exit={{ scaleY: 0, opacity: 0 }}
                      transition={tween("move")}
                      style={{ originY: 1 }}
                      className={cn(
                        "relative block",
                        LAYER_FRONT,
                        layerH,
                        layerW,
                        i % 2 === 1 && "translate-x-[0.5px]",
                      )}
                    >
                      <span aria-hidden className={LAYER_SIDE} />
                    </motion.span>
                  ))}
                </AnimatePresence>
                {m.heldLayers > 0 && (
                  <span
                    aria-hidden
                    className="bg-primary/18 border-primary/65 absolute right-[-7px] bottom-0 left-[-2px] rounded-[2px] border-y"
                    style={{ height: m.heldLayers * layerStep }}
                  />
                )}
              </span>
            </>
          )}
        </span>
      </span>

      {/* Bin tag clipped directly onto the h-9 brushed-aluminum rail of the 3D shelf deck. */}
      <span className="flex h-9 w-full items-center justify-center px-1.5">
        <BinTag
          code={row.code}
          count={counted ? row.on_hand : null}
          tone={verdict.tone}
          selected={selected}
          className="group-focus-visible:ring-ring/60 group-focus-visible:ring-2"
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
          {canDrag && <span className="text-muted-foreground text-[11px]">Drag to move bay</span>}
        </TooltipContent>
      )}
    </Tooltip>
  );
}, bayPropsEqual);
