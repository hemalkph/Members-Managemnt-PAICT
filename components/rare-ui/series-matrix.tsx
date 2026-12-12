"use client";

// Idea from Rare UI, GitHub Activity (https://rareui.com).
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: one tile for each exam with the grade and the mark in it, not a square for each day, with room above for a line.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SeriesTile = {
  key: string;
  name: string;
  /** Read out, and shown by the caller when the tile is chosen. */
  detail: string;
  /** Left out for an exam without a final mark, which is an empty tile. */
  main?: string;
  sub?: string;
  className?: string;
};

export function SeriesMatrix({
  label,
  tiles,
  chosen,
  onChoose,
  children,
}: {
  label: string;
  tiles: SeriesTile[];
  chosen: string;
  onChoose: (key: string) => void;
  /** Drawn behind the tiles' columns, above the tiles. */
  children?: ReactNode;
}) {
  return (
    <div className="relative w-max min-w-full">
      {children}
      <ul aria-label={label} className="grid grid-flow-col" style={{ gridAutoColumns: "minmax(3rem, 1fr)" }}>
        {tiles.map((t) => (
          <li key={t.key}>
            <button
              type="button"
              aria-label={t.detail}
              aria-pressed={t.key === chosen}
              onClick={() => onChoose(t.key)}
              onFocus={() => onChoose(t.key)}
              onPointerEnter={() => onChoose(t.key)}
              className={cn(
                "focus-visible:ring-ring/50 relative flex w-full flex-col justify-end gap-1 rounded-lg p-0.5 outline-none focus-visible:ring-[3px]",
                children ? "h-48" : "h-16",
                t.key === chosen && "bg-foreground/5",
              )}
            >
              <span
                className={cn(
                  "grid h-11 w-full place-content-center rounded-md text-center",
                  t.main ? t.className : "border",
                )}
              >
                {t.main && <span className="text-sm leading-tight font-medium">{t.main}</span>}
                {t.sub && <span className="font-mono text-xs leading-tight tabular-nums">{t.sub}</span>}
              </span>
              <span className="text-muted-foreground w-full truncate text-center text-xs">{t.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
