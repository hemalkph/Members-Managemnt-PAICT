"use client";

import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  INSIGHT_GRADES,
  INSIGHT_STREAMS,
  PASS_LEVELS,
  SMALL_GROUP,
  zSummary,
  type InsightGrade,
  type InsightGroup,
  type InsightStream,
  type PassLevel,
} from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

/** Opens the side list with these students. */
export type ShowStudents = (title: string, students: AlStudent[]) => void;

export const count = (n: number) => n.toLocaleString("en-US");
export const students = (n: number) => `${count(n)} ${n === 1 ? "student" : "students"}`;

export type Swatch = {
  key: string;
  label: string;
  color: string;
  /** White figures in the light theme, for the two darker colours. */
  light?: boolean;
};

const STREAM_COLOR: Record<InsightStream, string> = {
  "Engineering Technology": "var(--chart-1)",
  Commerce: "var(--chart-3)",
  Arts: "var(--chart-2)",
  // Violet, because the pink next to teal looks the same to some colour-blind people.
  "Bio Systems Technology": "oklch(0.62 0.18 295)",
  Non: "var(--chart-4)",
  Other: "var(--muted-foreground)",
};
export const STREAM_SWATCHES: Swatch[] = INSIGHT_STREAMS.map((s) => ({
  key: s,
  label: s === "Other" ? "Other streams" : s,
  color: STREAM_COLOR[s],
  light: s === "Other",
}));
export const streamColor = (s: InsightStream) => STREAM_COLOR[s];

// The same colour for each grade as the Analytics tab.
const GRADE_COLOR: Record<InsightGrade, string> = {
  A: "var(--chart-1)",
  B: "var(--chart-2)",
  C: "var(--chart-3)",
  S: "var(--chart-5)",
  F: "var(--destructive)",
  AB: "var(--muted-foreground)",
};
export const GRADE_SWATCHES: Swatch[] = INSIGHT_GRADES.map((g) => ({
  key: g,
  label: g === "AB" ? "Absent" : g,
  color: GRADE_COLOR[g],
  light: g === "F" || g === "AB",
}));

const PASS_COLOR: Record<Exclude<PassLevel, "absent">, string> = {
  "3": "var(--chart-5)",
  "2": "var(--chart-1)",
  "1": "var(--chart-3)",
  "0": "var(--destructive)",
};
export const PASS_SWATCHES: Swatch[] = PASS_LEVELS.flatMap((p) =>
  p.key === "absent" ? [] : [{ ...p, color: PASS_COLOR[p.key], light: p.key === "0" }],
);

export function ChartCard({
  title,
  description,
  note,
  className,
  children,
}: {
  title: string;
  description: ReactNode;
  /** Who is missing from the chart, under it. */
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("min-w-0 gap-4", className)}>
      <CardHeader>
        <CardTitle className="text-base font-medium">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4">
        {children}
        {note && <p className="text-muted-foreground text-xs">{note}</p>}
      </CardContent>
    </Card>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground py-10 text-center text-sm">{children}</p>;
}

export function Legend({ items }: { items: Swatch[] }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// On phones the bar takes the whole width under its label.
const rowGrid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)_4rem]";
const rowBar = "order-last col-span-2 sm:order-none sm:col-span-1";
const rowButton =
  "hover:text-primary focus-visible:ring-ring/50 rounded-sm text-left text-sm break-words transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none";

export type StackRow = {
  key: string;
  label: string;
  parts: Record<string, AlStudent[]>;
  /** The right-hand column. */
  figure: ReactNode;
};

/** One bar a row, cut into coloured parts. A part opens its students, and so does the row's name. */
export function StackedRows({
  rows,
  swatches,
  scale,
  onShow,
}: {
  rows: StackRow[];
  swatches: Swatch[];
  /** "share": every bar is full width. "count": the longest bar is the biggest row. */
  scale: "share" | "count";
  onShow: ShowStudents;
}) {
  const sized = rows.map((r) => ({ ...r, total: swatches.reduce((n, s) => n + (r.parts[s.key]?.length ?? 0), 0) }));
  const max = Math.max(1, ...sized.map((r) => r.total));
  return (
    <ul className="space-y-2">
      {sized.map((r) => (
        <li key={r.key} className={rowGrid}>
          <button
            type="button"
            className={rowButton}
            disabled={r.total === 0}
            onClick={() => onShow(r.label, [...new Set(swatches.flatMap((s) => r.parts[s.key] ?? []))])}
          >
            {r.label}
          </button>
          <span
            className={cn("flex h-6", rowBar, scale === "count" && r.total / max < 0.3 ? "gap-px" : "gap-0.5")}
            style={{ width: scale === "share" ? "100%" : `${(r.total / max) * 100}%` }}
          >
            {swatches.map((s) => {
              const list = r.parts[s.key] ?? [];
              if (list.length === 0) return null;
              const share = list.length / r.total;
              const percent = scale === "share" && r.total >= SMALL_GROUP;
              return (
                <button
                  key={s.key}
                  type="button"
                  title={`${r.label}, ${s.label}: ${students(list.length)} (${Math.round(share * 100)}%)`}
                  aria-label={`${r.label}, ${s.label}: ${students(list.length)}`}
                  onClick={() => onShow(`${r.label}, ${s.label}`, list)}
                  className={cn(
                    "focus-visible:ring-ring @container min-w-px overflow-hidden rounded-[3px] font-mono text-[11px] tabular-nums transition-opacity outline-none hover:opacity-80 focus-visible:ring-2",
                    s.light ? "text-white dark:text-black" : "text-black",
                  )}
                  style={{ flex: `${list.length} 1 0`, background: s.color }}
                >
                  {/* Only where it fits: half a number reads as a wrong one. */}
                  <span className="hidden @min-[2.25rem]:inline">{percent ? `${Math.round(share * 100)}%` : count(list.length)}</span>
                </button>
              );
            })}
          </span>
          <span className="text-muted-foreground text-right font-mono text-xs tabular-nums">{r.figure}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Z-scores of several groups on one scale. The bar is the middle half of the group, the thin line
 * leaves out the lowest and highest tenth, and the dot is the middle student.
 */
export function RangeRows({
  groups,
  color,
  onShow,
}: {
  groups: InsightGroup[];
  color: (key: string) => string;
  onShow: ShowStudents;
}) {
  const rows = groups.map((g) => ({ ...g, z: zSummary(g.students) }));
  const drawn = rows.flatMap((r) => (r.z && r.z.n >= SMALL_GROUP ? [r.z] : []));
  if (drawn.length === 0) return <Empty>Not enough Z-scores to compare yet</Empty>;
  const low = Math.floor(Math.min(...drawn.map((z) => z.p10)) * 2) / 2;
  const high = Math.max(low + 0.5, Math.ceil(Math.max(...drawn.map((z) => z.p90)) * 2) / 2);
  const at = (z: number) => ((z - low) / (high - low)) * 100;
  const step = high - low > 3 ? 1 : 0.5;
  const ticks: number[] = [];
  for (let t = Math.ceil(low / step) * step; t <= high; t += step) ticks.push(t);

  return (
    <div>
      <ul className="space-y-2 sm:space-y-1">
        {rows.map(({ key, label, students: list, z }) => (
          <li key={key} className={rowGrid}>
            <button type="button" className={rowButton} onClick={() => onShow(label, list)}>
              {label}
            </button>
            <span className={cn("relative block h-7", rowBar)}>
              {ticks.map((t) => (
                <span
                  key={t}
                  aria-hidden
                  className={cn("absolute inset-y-0 w-px", t === 0 ? "bg-muted-foreground/40" : "bg-border")}
                  style={{ left: `${at(t)}%` }}
                />
              ))}
              {z && z.n >= SMALL_GROUP ? (
                <span
                  role="img"
                  className="absolute inset-0"
                  title={`${label}: middle ${z.mid.toFixed(2)}, half are between ${z.p25.toFixed(2)} and ${z.p75.toFixed(2)}, ${students(z.n)}`}
                  aria-label={`${label}: middle Z-score ${z.mid.toFixed(2)}, half are between ${z.p25.toFixed(2)} and ${z.p75.toFixed(2)}, ${students(z.n)}`}
                >
                  <span
                    className="absolute top-1/2 h-0.5 -translate-y-1/2"
                    style={{ left: `${at(z.p10)}%`, width: `${at(z.p90) - at(z.p10)}%`, background: color(key) }}
                  />
                  <span
                    className="absolute top-1/2 h-3.5 min-w-1 -translate-y-1/2 rounded-[4px]"
                    style={{ left: `${at(z.p25)}%`, width: `${at(z.p75) - at(z.p25)}%`, background: color(key) }}
                  />
                  <span
                    className="bg-card border-foreground absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                    style={{ left: `${at(z.mid)}%` }}
                  />
                </span>
              ) : (
                <span className="text-muted-foreground bg-card relative flex h-full w-fit items-center pr-2 text-xs">
                  {z ? `Only ${z.n} with a Z-score` : "No Z-scores"}
                </span>
              )}
            </span>
            <span className="text-right font-mono text-sm tabular-nums">
              {z && z.n >= SMALL_GROUP ? z.mid.toFixed(2) : "–"}
            </span>
          </li>
        ))}
      </ul>
      <div className={cn(rowGrid, "text-muted-foreground mt-1 font-mono text-[11px] tabular-nums")} aria-hidden>
        <span className="hidden font-sans text-xs sm:block">Z-score</span>
        <span className={cn("relative block h-4", rowBar)}>
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${at(t)}%` }}>
              {t}
            </span>
          ))}
        </span>
        <span className="hidden text-right font-sans text-xs sm:block">Middle</span>
      </div>
    </div>
  );
}

export const RANGE_HINT = "The bar holds the middle half of the group, the line leaves out the lowest and highest tenth, and the dot is the middle student";
