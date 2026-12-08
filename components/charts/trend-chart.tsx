"use client";

import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { ChartEmpty } from "./chart-empty";
import { allZero } from "./data";
import { ACCENT, AXIS_TICK, GRID, TOOLTIP_CLASS } from "./theme";

export type TrendDay = { date: string; count: number; total: number };

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Grey bars for each day, a blue line for the running total. */
export function TrendChart({
  days,
  dayLabel = "that day",
  totalLabel = "in all",
  empty = "The line starts with the first entry",
  height = 256,
}: {
  days: TrendDay[];
  dayLabel?: string;
  totalLabel?: string;
  empty?: string;
  height?: number;
}) {
  const reduceMotion = useReducedMotion();
  if (allZero(days.map((d) => d.total))) return <ChartEmpty height={height}>{empty}</ChartEmpty>;
  const peakDay = Math.max(1, ...days.map((d) => d.count));

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={days} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={28} />
          <YAxis yAxisId="total" allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={48} />
          {/* Daily bars sit low, under the line, so the running total stays the thing you read. */}
          <YAxis yAxisId="day" hide domain={[0, peakDay * 3]} />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as TrendDay;
              return (
                <div className={TOOLTIP_CLASS}>
                  <p className="font-medium">{shortDate(d.date)}</p>
                  <p className="text-muted-foreground mt-1 tabular-nums">
                    {d.count.toLocaleString()} {dayLabel} · {d.total.toLocaleString()} {totalLabel}
                  </p>
                </div>
              );
            }}
          />
          <Bar
            yAxisId="day"
            dataKey="count"
            fill="var(--muted-foreground)"
            fillOpacity={0.3}
            radius={[2, 2, 0, 0]}
            maxBarSize={10}
            isAnimationActive={!reduceMotion}
          />
          <Area
            yAxisId="total"
            type="monotone"
            dataKey="total"
            stroke={ACCENT}
            strokeWidth={2}
            fill={ACCENT}
            fillOpacity={0.08}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={!reduceMotion}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
