import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Figure = { label: string; value: ReactNode; note?: ReactNode; accent?: boolean };

/** A row of figures in one card: a label, one number and what it compares to. Numbers, not mini charts. */
export function FigureStrip({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <div
      className={cn(
        "bg-border grid grid-cols-2 gap-px overflow-hidden rounded-xl border",
        items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4",
        className,
      )}
    >
      {items.map((f) => (
        <div key={f.label} className="bg-card min-w-0 space-y-1 p-4">
          <p className="text-muted-foreground truncate text-xs">{f.label}</p>
          <p className={cn("truncate text-2xl font-medium tabular-nums", f.accent && "text-primary")}>{f.value}</p>
          {f.note !== undefined && <p className="text-muted-foreground truncate text-xs tabular-nums">{f.note}</p>}
        </div>
      ))}
    </div>
  );
}
