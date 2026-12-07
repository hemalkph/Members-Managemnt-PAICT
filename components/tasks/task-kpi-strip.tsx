"use client";

import { motion } from "motion/react";
import CountUp from "@/components/reactbits/count-up";
import { cn } from "@/lib/utils";

export type TaskKpiItem = {
  key: string;
  label: string;
  value: number;
  hint: string;
  /** Destructive figures turn red when above zero. */
  tone?: "default" | "destructive";
  active?: boolean;
  onClick?: () => void;
};

/** Glass figure tiles for the desk: label, a number that counts up, one line of context. Clicking one filters the list. */
export function TaskKpiStrip({ items, className }: { items: TaskKpiItem[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}>
      {items.map((item, i) => {
        const interactive = Boolean(item.onClick);
        const warn = item.tone === "destructive" && item.value > 0;
        return (
          <motion.button
            key={item.key}
            type="button"
            disabled={!interactive}
            onClick={item.onClick}
            aria-pressed={interactive ? Boolean(item.active) : undefined}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
            whileTap={{ scale: 0.97 }}
            className={cn(
              "relative space-y-1 overflow-hidden rounded-2xl border px-4 py-3.5 text-left backdrop-blur-xl transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70",
              item.active
                ? "border-white bg-white text-slate-900 shadow-lg"
                : "border-white/20 bg-white/10 text-white hover:bg-white/18",
              interactive ? "cursor-pointer" : "cursor-default",
            )}
          >
            <p className={cn("text-sm", item.active ? "text-slate-600" : "text-white/75")}>{item.label}</p>
            <p
              className={cn(
                "text-3xl font-semibold tabular-nums",
                warn && (item.active ? "text-destructive" : "text-[#fecaca]"),
              )}
            >
              <CountUp to={item.value} />
            </p>
            <p className={cn("truncate text-xs", item.active ? "text-slate-500" : "text-white/65")}>{item.hint}</p>
          </motion.button>
        );
      })}
    </div>
  );
}
