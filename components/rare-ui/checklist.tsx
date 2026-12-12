"use client";

// Rare UI, Task List (https://rareui.com/components/task-list), as the checks before an exam opens.
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: each line is ticked by what is true, not by hand, so nothing is struck through.

import { motion } from "motion/react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function Checklist({ items, className }: { items: { label: string; done: boolean }[]; className?: string }) {
  return (
    <ul className={cn("grid gap-2 text-sm", className)}>
      {items.map((item, i) => (
        <li key={i} className={cn("flex items-center gap-2 transition-colors", !item.done && "text-muted-foreground")}>
          <span
            aria-hidden
            className={cn(
              "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
              item.done && "bg-success border-success text-white",
            )}
          >
            <svg viewBox="0 0 12 12" className="size-3 fill-none stroke-current stroke-2">
              <motion.path
                d="M2.5 6.5 5 9l4.5-5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={false}
                animate={{ pathLength: item.done ? 1 : 0, opacity: item.done ? 1 : 0 }}
                transition={tween("move")}
              />
            </svg>
          </span>
          {item.label}
          <span className="sr-only">{item.done ? ", done" : ", not yet"}</span>
        </li>
      ))}
    </ul>
  );
}
