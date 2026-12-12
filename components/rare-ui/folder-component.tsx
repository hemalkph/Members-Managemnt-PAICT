"use client";

// Rare UI, Folder (https://rareui.com/components/folder).
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: opens when the parent says so, uses the app's colours and motion, and has no blur or SVG filters.

import { motion } from "motion/react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const FLAP =
  "M0 25C0 11.1929 11.1929 0 25 0H136.084C143.044 0 149.689 2.90139 154.42 8.00608L178.08 33.5343C182.811 38.639 189.456 41.5404 196.416 41.5404H296C309.807 41.5404 321 52.7333 321 66.5404V216C321 229.807 309.807 241 296 241H25C11.1929 241 0 229.807 0 216V25Z";

// Where each sheet sits when the folder is closed and open.
const SHEETS = [
  { closed: { x: 40, y: -10, rotate: 10 }, open: { x: 70, y: -120, rotate: 18 } },
  { closed: { x: 3, y: -20, rotate: 2 }, open: { x: 0, y: -140, rotate: -3 } },
  { closed: { x: -40, y: -22, rotate: -5 }, open: { x: -65, y: -130, rotate: -14 } },
];

/** A folder of answer sheets. Decoration only, so it is hidden from screen readers. */
export function Folder({ open, className }: { open: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn("relative h-40 w-44", className)}>
      <div className="absolute bottom-0 left-1/2 h-[270px] w-[321px] origin-bottom -translate-x-1/2 scale-50 perspective-midrange">
        <div className="bg-primary absolute inset-0 rounded-3xl" />
        {SHEETS.map((s, i) => (
          <motion.div
            key={i}
            initial={false}
            animate={open ? s.open : s.closed}
            transition={tween("sheet")}
            className="absolute top-7 left-1/2 -ml-20 h-52 w-40 space-y-3 rounded-2xl border border-black/10 bg-white p-4"
          >
            <div className="flex gap-1">
              {Array.from({ length: 6 }, (_, n) => (
                <span key={n} className="h-5 w-4 rounded-xs border border-black/30" />
              ))}
            </div>
            {["w-full", "w-4/5", "w-full", "w-3/5"].map((w, n) => (
              <span key={n} className={cn("block h-2 rounded-full bg-black/15", w)} />
            ))}
          </motion.div>
        ))}
        <motion.svg
          viewBox="0 0 321 241"
          initial={false}
          animate={{ rotateX: open ? -50 : -12 }}
          transition={tween("sheet")}
          className="absolute inset-x-0 bottom-0 w-full origin-bottom overflow-visible"
        >
          <path d={FLAP} className="fill-primary stroke-primary-foreground/40" />
          <path d={FLAP} className="fill-primary-foreground/15" />
        </motion.svg>
      </div>
    </div>
  );
}
