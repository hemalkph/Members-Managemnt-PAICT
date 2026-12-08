"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { MirrorBars } from "./mirror-bars";
import type { MonthBars } from "./month-bars";
import type { TrendChart } from "./trend-chart";

// recharts loads after the page frame; the skeleton holds the chart's height so nothing jumps.
const fill = () => <Skeleton className="h-full w-full rounded-lg" />;
const MonthBarsDyn = dynamic(() => import("./month-bars").then((m) => m.MonthBars), { ssr: false, loading: fill });
const TrendChartDyn = dynamic(() => import("./trend-chart").then((m) => m.TrendChart), { ssr: false, loading: fill });
const MirrorBarsDyn = dynamic(() => import("./mirror-bars").then((m) => m.MirrorBars), { ssr: false, loading: fill });

export function LazyMonthBars(props: ComponentProps<typeof MonthBars>) {
  return (
    <div style={{ height: props.height ?? 224 }}>
      <MonthBarsDyn {...props} />
    </div>
  );
}

export function LazyTrendChart(props: ComponentProps<typeof TrendChart>) {
  return (
    <div style={{ height: props.height ?? 256 }}>
      <TrendChartDyn {...props} />
    </div>
  );
}

export function LazyMirrorBars(props: ComponentProps<typeof MirrorBars>) {
  return (
    <div style={{ height: props.height ?? 256 }}>
      <MirrorBarsDyn {...props} />
    </div>
  );
}
