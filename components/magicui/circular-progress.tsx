"use client";

// Magic UI, Animated Circular Progress Bar (https://magicui.design/docs/components/animated-circular-progress-bar), MIT, (c) Magic UI.
// Rewritten: one thin ring that draws itself to the new share, with the percentage inside.

import { motion } from "motion/react";
import { tween } from "@/lib/motion";

export function CircularProgress({ value, label }: { /** 0 to 1. */ value: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="relative grid size-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-10 -rotate-90 fill-none stroke-[3]">
        <circle cx="20" cy="20" r="17" className="stroke-muted" />
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          strokeLinecap="round"
          className={value >= 1 ? "stroke-success" : "stroke-primary"}
          initial={false}
          animate={{ pathLength: value, opacity: value > 0 ? 1 : 0 }}
          transition={tween("sheet")}
        />
      </svg>
      <span className="font-mono text-[11px] tabular-nums">{Math.floor(value * 100)}</span>
    </span>
  );
}
