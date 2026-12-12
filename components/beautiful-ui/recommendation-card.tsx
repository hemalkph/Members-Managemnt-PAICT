// Beautiful UI, Recommendation Card (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: the meter shows how close two names are, with the number beside it, and there is no hidden drawer.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const BARS = 5;

function Meter({ score }: { score: number }) {
  const filled = Math.round(score * BARS);
  return (
    <span aria-hidden className="flex items-end gap-0.5">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} className={cn("h-3 w-1 rounded-full", i < filled ? "bg-primary" : "bg-foreground/15")} />
      ))}
    </span>
  );
}

export function RecommendationCard({
  title,
  body,
  score,
  scoreLabel,
  action,
}: {
  title: ReactNode;
  body?: ReactNode;
  /** 0 to 1. */
  score: number;
  scoreLabel: string;
  action: ReactNode;
}) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <div className="space-y-1.5 p-3 text-sm">
        <div className="font-medium">{title}</div>
        {body && <div className="text-muted-foreground">{body}</div>}
      </div>
      <div className="flex items-center justify-between gap-3 border-t px-3 py-2">
        <span className="text-muted-foreground flex items-center gap-2 text-xs">
          <Meter score={score} />
          {scoreLabel}
        </span>
        {action}
      </div>
    </div>
  );
}
