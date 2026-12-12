"use client";

// Pattern from React Bits, Status Mark (https://reactbits.dev), MIT with Commons Clause.
// Rewritten: one small sign beside a mark that draws itself into the next state.

import { AnimatePresence, motion } from "motion/react";
import { CloudOffIcon, TriangleAlertIcon } from "lucide-react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type MarkSign = "empty" | "saving" | "saved" | "offline" | "look";

const LABEL: Record<MarkSign, string> = {
  empty: "Not marked yet",
  saving: "Saving",
  saved: "Saved",
  offline: "Waiting for the connection",
  look: "Needs a look",
};

export function StatusMark({ sign, className }: { sign: MarkSign; className?: string }) {
  return (
    <span role="img" aria-label={LABEL[sign]} title={LABEL[sign]} className={cn("relative grid size-4 shrink-0 place-items-center", className)}>
      <AnimatePresence initial={false}>
        <motion.span
          key={sign}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={tween("quick")}
          className="absolute inset-0 grid place-items-center"
        >
          {sign === "offline" ? (
            <CloudOffIcon className="text-muted-foreground size-4" strokeWidth={1.5} />
          ) : sign === "look" ? (
            <TriangleAlertIcon className="text-warning size-4" strokeWidth={1.5} />
          ) : (
            <svg viewBox="0 0 16 16" className="size-4 fill-none stroke-[1.5]">
              {sign === "empty" && <circle cx="8" cy="8" r="5.5" className="stroke-border" />}
              {sign === "saving" && (
                <circle
                  cx="8"
                  cy="8"
                  r="5.5"
                  pathLength={1}
                  strokeDasharray="0.3 0.7"
                  strokeLinecap="round"
                  className="stroke-primary origin-center animate-spin"
                />
              )}
              {sign === "saved" && (
                <motion.path
                  d="M3.5 8.5 6.5 11.5l6-7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-success"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={tween("move")}
                />
              )}
            </svg>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
