"use client";

// Pattern from Beautiful UI, Task Rows (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: people instead of tasks, with the Animate UI highlight that follows the pointer.

import type { ReactNode } from "react";
import { Highlight, HighlightItem } from "@animate-ui/react/primitives/effects/highlight";

export function TaskRows({
  label,
  rows,
}: {
  label: string;
  rows: { key: string; onSelect: () => void; main: ReactNode; side: ReactNode }[];
}) {
  return (
    <Highlight hover className="bg-muted/60 rounded-xl">
      <ul aria-label={label} className="bg-card isolate grid rounded-xl border p-1">
        {rows.map((r) => (
          <li key={r.key}>
            <HighlightItem value={r.key}>
              <button
                type="button"
                onClick={r.onSelect}
                className="focus-visible:ring-ring/50 relative z-1 flex min-h-16 w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2.5 outline-none focus-visible:ring-[3px]"
              >
                {r.main}
                {r.side}
              </button>
            </HighlightItem>
          </li>
        ))}
      </ul>
    </Highlight>
  );
}
