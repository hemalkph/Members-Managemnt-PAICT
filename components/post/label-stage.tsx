"use client";

// The label sheets as things on a desk: a pile of A4 pages to flip through, small coloured copies to jump with,
// and one label picked up to look at. The flip follows SmoothUI's Coverflow Carousel (https://smoothui.dev).

import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { SPRING } from "@/components/paper/kit";
import { LabelFace, PreviewPage, sheetVars, useSheetZoom, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { cn } from "@/lib/utils";
import { geometry, sheetRange, type SheetCell, type SheetLayout } from "@/lib/post/sheets";
import "./label-desk.css";

const PILE_HUES = [258, 345, 176, 130, 300, 20, 220];
/** Each pile has its own colour on this page. Special parcels share gold. Printed labels stay black and white. */
export const pileHue = (tray: number, special: boolean) => (special ? 75 : PILE_HUES[(tray - 1) % PILE_HUES.length]);

/** A sheet too small to read: one coloured square for each label. */
export function MiniSheet({
  cells,
  layout,
  byId,
  flagged,
  className,
}: {
  cells: SheetCell[];
  layout: Pick<SheetLayout, "cols" | "rows" | "orientation">;
  byId?: Map<string, StudioLabel>;
  flagged?: Set<string>;
  className?: string;
}) {
  return (
    <span
      className={cn("ls-mini", className)}
      data-tall={layout.orientation === "portrait" || undefined}
      style={{ gridTemplate: `repeat(${layout.rows}, 1fr) / repeat(${layout.cols}, 1fr)` }}
      aria-hidden
    >
      {cells.map((c, i) => {
        const l = c?.type === "label" ? byId?.get(c.parcelId) : undefined;
        return (
          <i
            key={i}
            data-kind={c?.type ?? "empty"}
            data-bad={(l && flagged?.has(l.id)) || undefined}
            style={l && ({ "--h": pileHue(l.tray, l.special) } as CSSProperties)}
          />
        );
      })}
    </span>
  );
}

const MM = 96 / 25.4;

/** One label at its real shape, scaled to fit a space on the screen. */
export function Sticker({ label, layout, pt, tight, width, height }: { label: StudioLabel; layout: SheetLayout; pt?: number; tight?: boolean; width: number; height: number }) {
  const g = geometry(layout);
  return (
    <div className="ls-sticker" style={{ ...sheetVars(layout), zoom: Math.min(width / (g.cellW * MM), height / (g.cellH * MM)) }}>
      <div className={`pl-cell ${tight ? "pl-tight" : ""}`}>
        <LabelFace label={label} layout={layout} pt={pt} />
      </div>
    </div>
  );
}

// Going on, the top sheet is pulled away to the left. Going back, it is laid on the pile again.
const FLIP: Variants = {
  enter: (dir: number) => (dir > 0 ? { x: 0, y: 7, scale: 0.985, rotate: 0, opacity: 1, zIndex: 0 } : { x: "-34%", y: 0, scale: 1, rotate: -5, opacity: 0, zIndex: 2 }),
  rest: { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, zIndex: 1 },
  leave: (dir: number) => (dir > 0 ? { x: "-34%", rotate: -5, opacity: 0, zIndex: 2 } : { y: 7, scale: 0.985, opacity: 0, zIndex: 0 }),
};

const COARSE = "(pointer: coarse)";
const subscribeTouch = (cb: () => void) => {
  const m = window.matchMedia(COARSE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function SheetStage({
  pages,
  page,
  dir = 1,
  onPage,
  byId,
  layout,
  fits,
  tight,
  flagged,
  picked,
  onPick,
  find,
}: {
  pages: SheetCell[][];
  page: number;
  /** Which way the last flip went. */
  dir?: number;
  onPage?: (page: number) => void;
  byId: Map<string, StudioLabel>;
  layout: SheetLayout;
  fits?: Map<string, Fit>;
  tight?: Set<string>;
  flagged?: Set<string>;
  picked?: string | null;
  onPick?: (label: StudioLabel) => void;
  find?: ReactNode;
}) {
  const { ref, zoom } = useSheetZoom(layout);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useSyncExternalStore(subscribeTouch, () => window.matchMedia(COARSE).matches, () => false);
  const dragged = useRef(false);
  const last = pages.length - 1;
  const cells = pages[page] ?? [];
  const go = (to: number) => to >= 0 && to <= last && to !== page && onPage?.(to);
  const g = geometry(layout);

  // Only the strip moves, never the page around it.
  useEffect(() => {
    const el = strip.current?.children[page] as HTMLElement | undefined;
    if (el && strip.current) strip.current.scrollTo({ left: el.offsetLeft - (strip.current.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [page]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input")) return;
    e.preventDefault();
    if ((e.target as HTMLElement).closest(".ls-pages")) ref.current?.focus({ preventScroll: true });
    go(page + step);
  };

  return (
    <section
      className="ls-stage"
      aria-label="Label sheets"
      style={{ "--ratio": g.pageW / g.pageH } as CSSProperties}
      onKeyDown={onPage && onKeyDown}
    >
      <div className="ls-pages" ref={ref} tabIndex={onPage && last > 0 ? 0 : undefined} role="group" aria-label={onPage ? `Sheet ${page + 1} of ${pages.length}. Left and right arrows turn the sheets.` : "Sheet"}>
        {last - page > 0 && <i className="ls-under" />}
        {last - page > 1 && <i className="ls-under" data-deep />}
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div
            key={page}
            className="ls-sheet"
            custom={dir}
            variants={FLIP}
            initial="enter"
            animate="rest"
            exit="leave"
            transition={{ ...SPRING, opacity: { duration: 0.18 }, zIndex: { duration: 0 } }}
            drag={touch && last > 0 ? "x" : false}
            dragSnapToOrigin
            dragElastic={0.5}
            dragConstraints={{ left: 0, right: 0 }}
            onPointerDownCapture={() => {
              dragged.current = false;
            }}
            onDragStart={() => {
              dragged.current = true;
            }}
            onDragEnd={(_, i) => {
              if (i.offset.x < -50 || i.velocity.x < -350) go(page + 1);
              else if (i.offset.x > 50 || i.velocity.x > 350) go(page - 1);
            }}
            // Letting go after a pull is not a tap on a label.
            onClickCapture={(e) => dragged.current && e.stopPropagation()}
          >
            <PreviewPage zoom={zoom} cells={cells} byId={byId} layout={layout} fits={fits} tight={tight} flagged={flagged} picked={picked} onPick={onPick} />
          </motion.div>
        </AnimatePresence>
      </div>

      {onPage && (
        <div className="ls-bar">
          {last > 0 && (
            <>
              <button type="button" className="ps-step" aria-label="Sheet before" disabled={page === 0} onClick={() => go(page - 1)}>
                <ChevronLeftIcon className="size-4" />
              </button>
              <button type="button" className="ps-step" aria-label="Next sheet" disabled={page === last} onClick={() => go(page + 1)}>
                <ChevronRightIcon className="size-4" />
              </button>
            </>
          )}
          <p className="ps-n" aria-live="polite">
            <b>
              Sheet {page + 1} of {pages.length}
            </b>
            <span className="ps-q">{sheetRange(cells)}</span>
          </p>
          {find}
        </div>
      )}
      {onPage && last > 0 && (
        <div className="ls-strip" ref={strip}>
          {pages.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Sheet ${i + 1}, ${sheetRange(p)}${p.some((c) => c?.type === "label" && flagged?.has(c.parcelId)) ? ", needs fixing" : ""}`}
              aria-current={i === page || undefined}
              onClick={() => go(i)}
            >
              {i === page && <motion.span layoutId="ls-sheet" className="ps-mark" transition={{ type: "spring", stiffness: 380, damping: 34 }} />}
              <MiniSheet cells={p} layout={layout} byId={byId} flagged={flagged} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
