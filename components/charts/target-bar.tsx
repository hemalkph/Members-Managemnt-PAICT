import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A bar against a target tick. The part past the target is drawn in toned red and the
 * overrun is said in words. `max` lets several bars share one scale.
 */
export function TargetBar({
  value,
  target,
  extra = 0,
  max,
  tone = "neutral",
  label,
  figure,
  note,
}: {
  value: number;
  target: number | null;
  /** A lighter segment after the value, like work still waiting. */
  extra?: number;
  max?: number;
  tone?: "accent" | "neutral";
  label: ReactNode;
  figure: ReactNode;
  note?: ReactNode;
}) {
  const scale = Math.max(1, max ?? Math.max(value + extra, target ?? 0) * 1.1);
  const w = (n: number) => `${Math.min(100, Math.max(0, (n / scale) * 100))}%`;
  const within = target === null ? value : Math.min(value, target);
  const over = target === null ? 0 : Math.max(0, value - target);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 font-mono text-xs tabular-nums">{figure}</span>
      </div>
      <div className="bg-muted relative flex h-2 rounded-full">
        <span className={cn("h-full rounded-l-full", tone === "accent" ? "bg-primary" : "bg-muted-foreground/50", !over && !extra && "rounded-r-full")} style={{ width: w(within) }} />
        {over > 0 && <span className="bg-destructive/60 h-full" style={{ width: w(over) }} />}
        {extra > 0 && <span className="bg-muted-foreground/20 h-full rounded-r-full" style={{ width: w(extra) }} />}
        {target !== null && (
          <span aria-hidden className="bg-foreground absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full" style={{ left: w(target) }} />
        )}
      </div>
      {note && <p className="text-muted-foreground text-xs tabular-nums">{note}</p>}
    </div>
  );
}
