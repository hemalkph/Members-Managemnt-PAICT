"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { ChartEmpty } from "@/components/charts/chart-empty";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { paidChartRows } from "@/lib/class-ops/desk";
import { monthLabel } from "@/lib/core/month";
import { DURATION } from "@/lib/motion";

const HEIGHT = 220;

/** Paid students per class: last month next to this month so far. The page's one chart. */
export function PaidChart({
  rows,
  month,
  prevMonth,
}: {
  rows: ReturnType<typeof paidChartRows>;
  month: string;
  prevMonth: string;
}) {
  const reduce = useReducedMotion();
  if (rows.every((r) => r.lastMonth === 0 && r.soFar === 0)) {
    return (
      <ChartEmpty height={HEIGHT}>
        No paid counts in {monthLabel(prevMonth)} or {monthLabel(month)} yet
      </ChartEmpty>
    );
  }
  const config: ChartConfig = {
    lastMonth: { label: `${monthLabel(prevMonth)}`, color: "var(--chart-2)" },
    soFar: { label: `${monthLabel(month)} so far`, color: "var(--chart-1)" },
  };
  const animation = {
    isAnimationActive: !reduce,
    animationDuration: DURATION.chart * 1000,
    animationEasing: "ease-out" as const,
  };
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: HEIGHT }}>
      <BarChart data={rows} margin={{ top: 8, right: 4, left: -16, bottom: 0 }} barCategoryGap="24%" barGap={4}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="name"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          interval={0}
          tick={{ fontFamily: "var(--font-mono)", fontSize: 11 }}
        />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={44}
          tick={{ fontFamily: "var(--font-mono)", fontSize: 11 }}
        />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="lastMonth" fill="var(--color-lastMonth)" radius={[4, 4, 0, 0]} maxBarSize={28} {...animation} />
        <Bar dataKey="soFar" fill="var(--color-soFar)" radius={[4, 4, 0, 0]} maxBarSize={28} {...animation} />
      </BarChart>
    </ChartContainer>
  );
}
