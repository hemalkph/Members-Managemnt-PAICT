"use client";

// Pattern from Beautiful UI, Fine Tune Card (https://www.beautifului.dev).
// Rewritten for the pass mark and the grades: a slider and a number for each line.

import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";

export type TuneLine = { key: string; label: string; value: number; min: number; max: number };

export function FineTuneCard({
  title,
  lines,
  onChange,
  footer,
}: {
  title: string;
  lines: TuneLine[];
  onChange: (key: string, value: number) => void;
  footer?: ReactNode;
}) {
  const id = useId();
  const set = (line: TuneLine, text: string) => {
    const n = Number(text);
    if (text !== "" && Number.isFinite(n)) onChange(line.key, Math.min(line.max, Math.max(line.min, n)));
  };
  return (
    <section className="bg-card rounded-xl border p-4">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      <div className="grid gap-2">
        {lines.map((l) => (
          <div key={l.key} className="grid grid-cols-[5rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
            <label htmlFor={`${id}-${l.key}`}>{l.label}</label>
            <input
              type="range"
              aria-hidden
              tabIndex={-1}
              min={0}
              max={100}
              value={l.value}
              onChange={(e) => set(l, e.target.value)}
              className="accent-primary min-w-0"
            />
            <Input
              id={`${id}-${l.key}`}
              // Typing 7 on the way to 75 must not be pushed to the lowest allowed number.
              key={l.value}
              defaultValue={l.value}
              inputMode="decimal"
              onBlur={(e) => set(l, e.target.value)}
              className="h-9 text-right font-mono text-base tabular-nums md:text-sm"
            />
          </div>
        ))}
      </div>
      {footer && <div className="text-muted-foreground mt-3 border-t pt-3 text-sm">{footer}</div>}
    </section>
  );
}
