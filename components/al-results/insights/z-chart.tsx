"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { AXIS_TICK, GRID } from "@/components/charts/theme";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { streamOf, zHistogram, zSummary, Z_STEP, SMALL_GROUP } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { count, Empty, Legend, STREAM_SWATCHES, type ShowStudents } from "./parts";

// Recharts names CSS variables after the keys, so streams go in as s0, s1 and so on.
const config = Object.fromEntries(STREAM_SWATCHES.map((s, i) => [`s${i}`, { label: s.label, color: s.color }])) satisfies ChartConfig;

type Row = { x: number; label: string; total: number; students: AlStudent[] } & Record<string, unknown>;

/** Students in each 0.25 step of Z-score, coloured by stream. */
export function ZChart({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const reduceMotion = useReducedMotion();
  const bins = zHistogram(students);
  const zed = zSummary(students);
  if (bins.length === 0 || !zed) return <Empty>No Z-scores for these students yet</Empty>;

  const data = bins.map((b): Row => {
    const row: Row = {
      x: b.from + Z_STEP / 2,
      label: `${b.from.toFixed(2)} to ${b.to.toFixed(2)}`,
      total: b.total,
      students: b.students,
    };
    STREAM_SWATCHES.forEach((s, i) => (row[`s${i}`] = b.students.filter((x) => streamOf(x) === s.key).length));
    return row;
  });
  const used = STREAM_SWATCHES.map((s, i) => ({ ...s, id: `s${i}` })).filter((s) => data.some((d) => (d[s.id] as number) > 0));
  const first = bins[0].from;
  const last = bins[bins.length - 1].to;
  const ticks: number[] = [];
  for (let t = Math.ceil(first * 2) / 2; t <= last; t += 0.5) ticks.push(t);

  return (
    <div className="space-y-3">
      <Legend items={used} />
      <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
        <BarChart data={data} margin={{ left: 0, right: 8, top: 20 }} barCategoryGap={2} accessibilityLayer={false}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="x" type="number" domain={[first, last]} ticks={ticks} tickLine={false} axisLine={false} tick={AXIS_TICK} tickMargin={8} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={36} />
          <ChartTooltip
            cursor={{ opacity: 0.5 }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined;
              return (
                <ChartTooltipContent
                  active={active}
                  payload={(payload ?? []).filter((p) => Number(p.value) > 0) as never}
                  labelFormatter={() => `${row?.label}, ${count(row?.total ?? 0)} in all`}
                />
              );
            }}
          />
          {used.map((s) => (
            <Bar
              key={s.id}
              dataKey={s.id}
              stackId="z"
              fill={`var(--color-${s.id})`}
              stroke="var(--card)"
              strokeWidth={1}
              className="cursor-pointer"
              isAnimationActive={!reduceMotion}
              onClick={(bar) => {
                const row = (bar as { payload?: Row }).payload;
                if (row) onShow(`Z-score ${row.label}`, row.students);
              }}
            />
          ))}
          {zed.n >= SMALL_GROUP && (
            <ReferenceLine
              x={zed.mid}
              stroke="var(--foreground)"
              strokeDasharray="6 4"
              label={{ value: `Middle ${zed.mid.toFixed(2)}`, position: "top", fontSize: 11, fill: "var(--foreground)" }}
            />
          )}
        </BarChart>
      </ChartContainer>
      <details className="text-sm">
        <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer py-1 text-xs">Show the numbers</summary>
        <ul className="mt-2 grid grid-cols-2 gap-x-6 sm:grid-cols-3">
          {bins.map((b, i) => (
            <li key={b.from}>
              <button
                type="button"
                disabled={b.total === 0}
                onClick={() => onShow(`Z-score ${data[i].label}`, b.students)}
                className="hover:bg-muted focus-visible:ring-ring/50 flex w-full justify-between gap-2 rounded-md px-2 py-1.5 font-mono text-xs tabular-nums outline-none focus-visible:ring-2 disabled:pointer-events-none"
              >
                <span className="text-muted-foreground">{data[i].label}</span>
                <span>{count(b.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
