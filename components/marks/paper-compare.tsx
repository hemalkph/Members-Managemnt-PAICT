"use client";

import { useState } from "react";
import { gradeFill } from "@/components/marks/parts";
import type { PaperPair } from "@/lib/marks/results";
import { cn } from "@/lib/utils";

const TICKS = [0, 50, 100];
/** How close the pointer has to be, as a share of the chart. */
const REACH = 6;

/** Each student who wrote both papers. On the line the two marks are equal. */
export function PaperCompare({ pairs, onOpen }: { pairs: PaperPair[]; onOpen: (studentId: string) => void }) {
  const [near, setNear] = useState<PaperPair | null>(null);
  const find = (e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    const y = 100 - ((e.clientY - box.top) / box.height) * 100;
    let best: PaperPair | null = null;
    let least = REACH;
    for (const p of pairs) {
      const away = Math.hypot(p.mcq - x, p.essay - y);
      if (away <= least) [best, least] = [p, away];
    }
    return best;
  };
  const above = pairs.filter((p) => p.essay > p.mcq).length;
  const below = pairs.filter((p) => p.essay < p.mcq).length;

  return (
    <figure className="mx-auto grid w-full max-w-md grid-cols-[2rem_minmax(0,1fr)] gap-x-2 gap-y-2">
      <div aria-hidden className="text-muted-foreground relative font-mono text-xs">
        {TICKS.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${t}%` }}>
            {t}
          </span>
        ))}
      </div>
      <div
        role="img"
        aria-label={`${above} students did better in Essay and ${below} in MCQ`}
        onPointerMove={(e) => setNear(find(e))}
        onPointerLeave={() => setNear(null)}
        onClick={(e) => {
          const hit = find(e);
          if (hit) onOpen(hit.id);
        }}
        className={cn("relative aspect-square border-b border-l", near && "cursor-pointer")}
      >
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="stroke-foreground/40 absolute inset-0 size-full"
        >
          <line x1="0" y1="100" x2="100" y2="0" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="text-muted-foreground absolute top-1 left-3 text-xs">Better in Essay</span>
        <span className="text-muted-foreground absolute right-1 bottom-2 text-xs">Better in MCQ</span>
        {pairs.map((p) => (
          <span
            key={p.id}
            className={cn(
              "ring-card absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full ring-1",
              gradeFill(p.grade),
              near?.id === p.id && "ring-foreground z-1 ring-2",
            )}
            style={{ left: `${p.mcq}%`, bottom: `${p.essay}%` }}
          />
        ))}
        {near && (
          <div
            className={cn(
              "glass-panel pointer-events-none absolute z-2 w-max max-w-48 rounded-xl border px-3 py-2 text-xs",
              near.mcq > 50 ? "-translate-x-[calc(100%+0.75rem)]" : "translate-x-3",
              near.essay > 50 ? "translate-y-full" : "",
            )}
            style={{ left: `${near.mcq}%`, bottom: `${near.essay}%` }}
          >
            <p className="truncate font-medium">{near.name}</p>
            <p className="text-muted-foreground">
              MCQ {Math.round(near.mcq)}%, Essay {Math.round(near.essay)}%
            </p>
          </div>
        )}
      </div>
      <div aria-hidden className="text-muted-foreground relative col-start-2 h-9 text-xs">
        {TICKS.map((t) => (
          <span
            key={t}
            className={cn("absolute font-mono", t === 100 ? "-translate-x-full" : t > 0 && "-translate-x-1/2")}
            style={{ left: `${t}%` }}
          >
            {t}
          </span>
        ))}
        <span className="absolute inset-x-0 bottom-0 text-center">MCQ across and Essay up, both in percent</span>
      </div>
    </figure>
  );
}
