"use client";

import Link from "next/link";
import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export type SlidingTab = {
  key: string;
  label: string;
  count?: number;
  /** A link tab (for views kept in the URL) … */
  href?: string;
  /** … or a button tab. */
  onSelect?: () => void;
};

/** Tabs with a pill that slides to the selected one (animate-ui style). */
export function SlidingTabs({
  tabs,
  value,
  className,
  tone = "default",
  "aria-label": ariaLabel,
}: {
  tabs: SlidingTab[];
  value: string;
  className?: string;
  /** "glass" for use on the desk backdrop. */
  tone?: "default" | "glass";
  "aria-label"?: string;
}) {
  const id = useId();
  const glass = tone === "glass";
  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-1 rounded-full p-1",
        glass ? "bg-white/12 ring-1 ring-white/20 backdrop-blur-md" : "bg-muted ring-1 ring-black/5 dark:ring-white/5",
        className,
      )}
    >
      {tabs.map((t) => {
        const active = t.key === value;
        const inner = (
          <>
            {active && (
              <motion.span
                layoutId={`tab-${id}`}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className={cn(
                  "absolute inset-0 -z-10 rounded-full",
                  glass ? "bg-white shadow-sm" : "glass-pill border",
                )}
              />
            )}
            {t.label}
            {t.count !== undefined && (
              <span
                className={cn(
                  "font-mono text-xs tabular-nums",
                  glass
                    ? active
                      ? "text-[#0838A8]/70"
                      : "text-white/70"
                    : t.count === 0
                      ? "text-muted-foreground/60"
                      : "text-muted-foreground",
                )}
              >
                {t.count}
              </span>
            )}
          </>
        );
        const cls = cn(
          "relative isolate inline-flex h-8 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2",
          glass
            ? active
              ? "text-[#0838A8] focus-visible:ring-white/60"
              : "text-white/85 hover:text-white focus-visible:ring-white/60"
            : active
              ? "text-foreground focus-visible:ring-ring/50"
              : "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50",
        );
        return t.href ? (
          <Link key={t.key} href={t.href} aria-current={active ? "page" : undefined} className={cls} scroll={false}>
            {inner}
          </Link>
        ) : (
          <button key={t.key} type="button" aria-pressed={active} onClick={t.onSelect} className={cls}>
            {inner}
          </button>
        );
      })}
    </nav>
  );
}
