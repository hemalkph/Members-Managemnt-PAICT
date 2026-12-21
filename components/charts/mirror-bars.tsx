"use client";

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { formatLKR, formatLKRCompact } from "@/lib/core/format";
import { ChartEmpty } from "./chart-empty";
import { allZero, niceAxis, type MirrorRow } from "./data";
import { ACCENT, AXIS_TICK, GRID, TOOLTIP_CLASS } from "./theme";

const INCOME = "var(--chart-2)";
const COSTS = "var(--chart-3)";

/** Income (teal) rising above the line, costs (orange) hanging below it, profit as the blue line between.
 * With `classes` the columns are classes, not months, so each margin is a dot and nothing joins them. */
export function MirrorBars({ data, height = 256, classes = false }: { data: MirrorRow[]; height?: number; classes?: boolean }) {
  const reduceMotion = useReducedMotion();
  if (allZero(data.flatMap((d) => [d.income, d.costs]))) {
    return <ChartEmpty height={height}>No income or costs {classes ? "this month" : "in these months"} yet</ChartEmpty>;
  }
  const axis = niceAxis(data.flatMap((d) => [d.income, d.costs, d.profit]));

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} stackOffset="sign" margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} tickMargin={8} />
          <YAxis
            domain={axis.domain}
            ticks={axis.ticks}
            tickLine={false}
            axisLine={false}
            tick={AXIS_TICK}
            width={64}
            tickFormatter={(v: number) => formatLKRCompact(v)}
          />
          <ReferenceLine y={0} stroke="var(--border)" />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as MirrorRow;
              return (
                <div className={TOOLTIP_CLASS}>
                  <p className="font-medium">{d.label}</p>
                  <dl className="text-muted-foreground mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums">
                    <dt>Income</dt>
                    <dd className="text-right">{formatLKR(d.income)}</dd>
                    <dt>Costs{d.estimate ? " (estimate)" : ""}</dt>
                    <dd className="text-right">{formatLKR(-d.costs)}</dd>
                    <dt className="text-foreground">{classes ? "Margin" : "Profit"}</dt>
                    <dd className={d.profit < 0 ? "text-destructive text-right" : "text-foreground text-right"}>
                      {formatLKR(d.profit)}
                    </dd>
                  </dl>
                </div>
              );
            }}
          />
          <Bar dataKey="income" stackId="m" fill={INCOME} maxBarSize={44} radius={[4, 4, 0, 0]} isAnimationActive={!reduceMotion} />
          <Bar dataKey="costs" stackId="m" maxBarSize={44} radius={[0, 0, 4, 4]} isAnimationActive={!reduceMotion}>
            {data.map((d) => (
              // Staff pay that is still an estimate is drawn lighter.
              <Cell key={d.key} fill={COSTS} fillOpacity={d.estimate ? 0.45 : 0.9} stroke={d.estimate ? COSTS : undefined} strokeDasharray={d.estimate ? "3 3" : undefined} />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="profit"
            stroke={ACCENT}
            strokeWidth={classes ? 0 : 2}
            dot={{ r: classes ? 5 : 3, fill: ACCENT }}
            activeDot={{ r: 4 }}
            isAnimationActive={!reduceMotion}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
