"use client";

// The hand-drawn pieces Tute stock and Speed Post share: a booklet, a pen tick, and the Undo message.

import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { bookletBadgeLines, inferTuteKind } from "@/lib/tutes/helpers";
import { cn } from "@/lib/utils";
import "./kit.css";

export const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;
export const SOFT = { type: "spring", stiffness: 240, damping: 27 } as const;

/** Same colour for the same kind of tute everywhere. */
const HUE = { paper: 258, note: 176, book: 48, tute: 345 } as const;

/** A booklet with its code on the cover. The name is always written beside it, so it is hidden from screen readers. */
export function Booklet({ code, name, width, plain, cover, className }: { code: string; name: string; width: number; plain?: boolean; /** Its cover photo. */ cover?: string; className?: string }) {
  const [top, bottom] = bookletBadgeLines(code, name);
  return (
    <span
      className={cn("pk-book", plain && "pk-plain", className)}
      style={{ "--b": HUE[inferTuteKind(name, code)], width } as CSSProperties}
      aria-hidden
    >
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private link that changes every hour
        <img src={cover} alt="" loading="lazy" decoding="async" draggable={false} />
      ) : (
        <span>
          <b>{top}</b>
          {bottom && <b>{bottom}</b>}
        </span>
      )}
    </span>
  );
}

/** A tick drawn with a pen, a little outside its box. */
export function PenTick({ on }: { on: boolean }) {
  return (
    <svg className="pk-tick" viewBox="0 0 22 18" aria-hidden>
      <AnimatePresence initial={false}>
        {on && (
          <motion.path
            d="M2 10.5C4 12 5.6 14 7 16C10 9 14 4.5 20 1.5"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: "easeOut", opacity: { duration: 0.01 } }}
          />
        )}
      </AnimatePresence>
    </svg>
  );
}

let last: string | number | undefined;

/**
 * Says what was done and offers to take it back for 8 seconds, instead of asking "Are you sure?" first.
 * Only the newest one stays: taking back an older save would be refused after a newer one.
 */
export function undoToast(text: string, undo: () => void) {
  if (last !== undefined) toast.dismiss(last);
  last = toast.success(text, { duration: 8000, action: { label: "Undo", onClick: undo } });
}
