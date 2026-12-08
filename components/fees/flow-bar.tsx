"use client";

import { motion, useReducedMotion } from "motion/react";
import type { FeeBucket } from "@/lib/fees/buckets";
import { DURATION, EASE, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Part = { key: "paid" | "promised" | "messaged" | "to_message" | "closed"; count: number; pct: number };

const META: Record<Part["key"], { label: string; fill: string }> = {
  paid: { label: "paid again", fill: "bg-chart-1" },
  promised: { label: "promised", fill: "bg-chart-2" },
  messaged: { label: "messaged", fill: "bg-chart-3" },
  to_message: { label: "to message", fill: "bg-chart-4" },
  closed: { label: "excused or left", fill: "bg-chart-5" },
};

/**
 * Last month's paid students as one bar, split by where they are this month. Click a part (or its legend
 * line) to list those students; extra legend lines pick every due student or the new ones.
 */
export function FlowBar({
  parts,
  total,
  prevLabel,
  currLabel,
  dueCount,
  newCount,
  active,
  onPick,
}: {
  parts: Part[];
  total: number;
  /** "Oct", the month the bar starts from. */
  prevLabel: string;
  currLabel: string;
  dueCount: number;
  newCount: number;
  active: FeeBucket;
  onPick: (bucket: FeeBucket) => void;
}) {
  const reduce = useReducedMotion();

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        <span className="font-mono tabular-nums">{total}</span> paid in {prevLabel}
        <span className="text-muted-foreground">, and where they are in {currLabel}</span>
      </p>

      {total === 0 ? (
        <div className="bg-muted h-10 rounded-lg" aria-hidden />
      ) : (
        <motion.div
          className="flex h-10 origin-left gap-0.5 overflow-hidden rounded-lg"
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: DURATION.chart, ease: EASE }}
          role="group"
          aria-label={`${total} paid in ${prevLabel}`}
        >
          {parts.map((p) => (
            // The one width-like animation: five segments sharing a bar, so the sum stays fixed.
            <motion.button
              key={p.key}
              type="button"
              onClick={() => onPick(p.key)}
              aria-label={`${p.count} ${META[p.key].label}`}
              aria-pressed={active === p.key}
              title={`${p.count} ${META[p.key].label}`}
              initial={false}
              animate={{ flexGrow: p.pct }}
              transition={tween("move")}
              style={{ flexBasis: 0, minWidth: p.count > 0 ? 6 : 0 }}
              className={cn(
                "focus-visible:ring-ring/50 relative h-full outline-none focus-visible:ring-[3px]",
                META[p.key].fill,
                p.count === 0 && "hidden",
              )}
            >
              {active === p.key && (
                <motion.span
                  layoutId="flow-active"
                  className="ring-foreground absolute inset-0 rounded-[inherit] ring-2 ring-inset"
                  transition={tween("move")}
                  aria-hidden
                />
              )}
            </motion.button>
          ))}
        </motion.div>
      )}

      <ul className="flex flex-wrap gap-x-1 gap-y-1 text-sm" aria-label="Pick a group">
        {parts.map((p) => (
          <li key={p.key}>
            <LegendButton active={active === p.key} onClick={() => onPick(p.key)}>
              <span className={cn("size-2 rounded-full", META[p.key].fill)} aria-hidden />
              <span className="font-mono tabular-nums">{p.count}</span> {META[p.key].label}
            </LegendButton>
          </li>
        ))}
        <li>
          <LegendButton active={active === "due_all"} onClick={() => onPick("due_all")}>
            <span className="font-mono tabular-nums">{dueCount}</span> due in all
          </LegendButton>
        </li>
        <li>
          <LegendButton active={active === "new"} onClick={() => onPick("new")}>
            <span className="font-mono tabular-nums">{newCount}</span> new in {currLabel}
          </LegendButton>
        </li>
      </ul>
    </div>
  );
}

function LegendButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors duration-200 ease-(--ease-desk) outline-none focus-visible:ring-[3px]",
        active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
