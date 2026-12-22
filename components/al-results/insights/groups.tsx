"use client";

import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { AXIS_TICK, GRID } from "@/components/charts/theme";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { byLiveClasses, byShy, passedAll, passLevel, SMALL_GROUP, type InsightGroup } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ChartCard, count, Empty, RANGE_HINT, RangeRows, students as studentsText, type ShowStudents } from "./parts";
import { PASS_HINT, PassRows } from "./pass-rows";

const LIVE_NOTE = "This shows who did well. It doesn't prove that classes were the reason";

export function Groups({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const shy = byShy(students);
  const live = byLiveClasses(students);
  const showLive: ShowStudents = (label, list) => onShow(`Live classes joined: ${label.toLowerCase()}`, list);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title="Subjects passed by shy" description={PASS_HINT}>
          <PassRows groups={shy} onShow={onShow} />
        </ChartCard>
        <ChartCard title="Z-score by shy" description={RANGE_HINT}>
          <RangeRows groups={shy} color={() => "var(--chart-1)"} onShow={onShow} />
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title="Passed all three, by live classes joined" description="Share of the students who sat the exam. Open a column to see who passed" note={LIVE_NOTE}>
          <LivePass groups={live} onShow={showLive} />
        </ChartCard>
        <ChartCard title="Z-score by live classes joined" description={RANGE_HINT} note={LIVE_NOTE}>
          <RangeRows groups={live} color={() => "var(--chart-2)"} onShow={showLive} />
        </ChartCard>
      </div>
    </>
  );
}

const config = { pct: { label: "Passed all three", color: "var(--chart-5)" } } satisfies ChartConfig;

function LivePass({ groups, onShow }: { groups: InsightGroup[]; onShow: ShowStudents }) {
  const reduceMotion = useReducedMotion();
  const rows = groups.map((g) => ({ ...g, ...passedAll(g.students) }));
  const shown = rows.filter((r) => r.n >= SMALL_GROUP);
  const small = rows.filter((r) => r.n < SMALL_GROUP);
  const open = (key: string) => {
    const g = groups.find((x) => x.key === key)!;
    onShow(`${g.label}, passed all three`, g.students.filter((s) => passLevel(s) === "3"));
  };
  if (shown.length === 0) return <Empty>Not enough results to compare yet</Empty>;
  return (
    <div className="space-y-3">
      <ChartContainer config={config} className="aspect-auto h-[220px] w-full">
        <BarChart data={shown} margin={{ left: 0, right: 8, top: 20 }} accessibilityLayer={false}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} tickMargin={8} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} tick={AXIS_TICK} width={40} />
          <Bar
            dataKey="pct"
            fill="var(--color-pct)"
            radius={[4, 4, 0, 0]}
            maxBarSize={56}
            isAnimationActive={!reduceMotion}
            className="cursor-pointer"
            onClick={(_, i) => open(shown[i].key)}
          >
            <LabelList dataKey="pct" position="top" formatter={(v) => `${v}%`} className="fill-foreground" fontSize={12} />
          </Bar>
        </BarChart>
      </ChartContainer>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {rows.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              onClick={() => open(r.key)}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm py-1 text-xs tabular-nums outline-none focus-visible:ring-2"
            >
              {r.label}: {count(r.passed)} of {count(r.n)}
            </button>
          </li>
        ))}
      </ul>
      {small.length > 0 && (
        <p className="text-muted-foreground text-xs">
          Groups under {studentsText(SMALL_GROUP)} have no column
        </p>
      )}
    </div>
  );
}
