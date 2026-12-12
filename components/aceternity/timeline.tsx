// Pattern from Aceternity UI, Timeline (https://ui.aceternity.com/components/timeline).
// Rewritten: small and still, one line for each change, without the gradient beam.

import type { ReactNode } from "react";

export function Timeline({ items }: { items: { key: string | number; title: ReactNode; detail: ReactNode }[] }) {
  return (
    <ol className="grid">
      {items.map((item, i) => (
        <li key={item.key} className="relative grid grid-cols-[1rem_minmax(0,1fr)] gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span aria-hidden className="bg-border absolute top-3 bottom-0 left-[7.5px] w-px" />}
          <span aria-hidden className="bg-card border-foreground/30 mt-1 size-4 rounded-full border-2" />
          <div className="min-w-0 text-sm">
            <p>{item.title}</p>
            <p className="text-muted-foreground text-xs">{item.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
