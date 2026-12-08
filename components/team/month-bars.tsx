"use client";

import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { ChartEmpty } from "@/components/charts/chart-empty";
import { allZero } from "@/components/charts/data";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatLKR, formatLKRCompact } from "@/lib/core/format";

/**
 * One series per month (pages or rupees), in blue with a soft gradient. The last month, the one
 * running now, is drawn strongest. Months with nothing at all show a sentence, not an empty axis.
 */
export function MonthBars({
  data,
  label,
  money = false,
  empty = "Nothing in these months yet",
}: {
  data: { label: string; value: number }[];
  label: string;
  money?: boolean;
  empty?: string;
}) {
  const reduceMotion = useReducedMotion();
  if (allZero(data.map((d) => d.value))) return <ChartEmpty height={220}>{empty}</ChartEmpty>;
  const config: ChartConfig = { value: { label, color: "var(--chart-1)" } };
  const last = data.length - 1;
  return (
    <ChartContainer config={config} className="aspect-auto h-[220px] w-full">
      <BarChart data={data} margin={{ top: 8, right: 4, left: money ? 4 : -16, bottom: 0 }} barCategoryGap="28%">
        <defs>
          <linearGradient id="month-bar-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-value)" stopOpacity={1} />
            <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.45} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={money ? 64 : 44}
          tickFormatter={money ? (v: number) => formatLKRCompact(v) : undefined}
        />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={<ChartTooltipContent valueFormatter={money ? formatLKR : undefined} />}
        />
        <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48} isAnimationActive={!reduceMotion}>
          {data.map((d, i) => (
            <Cell key={d.label} fill="url(#month-bar-fill)" fillOpacity={i === last ? 1 : 0.55} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
