"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { formatLKR, formatLKRCompact } from "@/lib/core/format";
import { ChartEmpty } from "./chart-empty";
import { allZero } from "./data";
import { ACCENT, AXIS_TICK, CAP, GRID, NEUTRAL, TOOLTIP_CLASS } from "./theme";

export type MonthBar = { key: string; label: string; value: number; cap?: number };

/** One bar per month: the month that matters in blue, the rest grey, waiting work as a lighter cap. */
export function MonthBars({
  data,
  selected,
  money = false,
  label,
  capLabel = "Waiting",
  empty = "Nothing to show for these months yet",
  height = 224,
}: {
  data: MonthBar[];
  selected?: string;
  money?: boolean;
  label: string;
  capLabel?: string;
  empty?: string;
  height?: number;
}) {
  const reduceMotion = useReducedMotion();
  if (allZero(data.flatMap((d) => [d.value, d.cap ?? 0]))) return <ChartEmpty height={height}>{empty}</ChartEmpty>;
  const pick = selected ?? data.at(-1)?.key;
  const fmt = (v: number) => (money ? formatLKR(v) : v.toLocaleString());
  const hasCap = data.some((d) => (d.cap ?? 0) > 0);

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: money ? 4 : -16, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} tickMargin={8} />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={AXIS_TICK}
            width={money ? 64 : 44}
            tickFormatter={money ? (v: number) => formatLKRCompact(v) : undefined}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as MonthBar;
              return (
                <div className={TOOLTIP_CLASS}>
                  <p className="font-medium">{d.label}</p>
                  <p className="text-muted-foreground mt-1 tabular-nums">
                    {label} {fmt(d.value)}
                  </p>
                  {(d.cap ?? 0) > 0 && (
                    <p className="text-muted-foreground tabular-nums">
                      {capLabel} {fmt(d.cap ?? 0)}
                    </p>
                  )}
                </div>
              );
            }}
          />
          <Bar
            dataKey="value"
            stackId="m"
            maxBarSize={48}
            radius={hasCap ? 0 : [4, 4, 0, 0]}
            isAnimationActive={!reduceMotion}
          >
            {data.map((d) => (
              <Cell key={d.key} fill={d.key === pick ? ACCENT : NEUTRAL} />
            ))}
          </Bar>
          {hasCap && (
            <Bar dataKey="cap" stackId="m" fill={CAP} maxBarSize={48} radius={[4, 4, 0, 0]} isAnimationActive={!reduceMotion} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
