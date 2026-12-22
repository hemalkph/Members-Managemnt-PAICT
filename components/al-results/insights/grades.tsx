"use client";

import { Cell, Label, Pie, PieChart } from "recharts";
import { useReducedMotion } from "motion/react";
import { RankedBars } from "@/components/charts/ranked-bars";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import {
  byStream,
  gradesOf,
  ictAgainstOthers,
  INSIGHT_GRADES,
  resultPatterns,
  SMALL_GROUP,
  subjectGrades,
  type GradeRow,
} from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ChartCard, count, Empty, GRADE_SWATCHES, Legend, StackedRows, students as studentsText, type ShowStudents, type Swatch } from "./parts";

const AGAINST: Swatch[] = [
  { key: "best", label: "ICT was their best", color: "var(--chart-5)" },
  { key: "level", label: "Level or in between", color: "var(--chart-1)" },
  { key: "weakest", label: "ICT was their weakest", color: "var(--chart-3)" },
];

export function Grades({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const patterns = resultPatterns(students);
  const subjects = subjectGrades(students);
  const main = subjects.filter((r) => r.total >= SMALL_GROUP).slice(0, 12);
  const rest = subjects.length - main.length;
  const against = byStream(students)
    .map((g) => ({ ...g, ict: ictAgainstOthers(g.students) }))
    .filter((g) => g.ict.best.length + g.ict.level.length + g.ict.weakest.length > 0);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <ChartCard className="xl:col-span-2" title="Overall results" description="The most common sets of three grades. Open one to see its students">
          <RankedBars
            limit={10}
            head={["Result", "Students"]}
            empty="No grades saved for these students yet"
            rows={patterns.map((p) => ({ key: p.key, label: p.label, value: p.students.length }))}
            onSelect={(key) => onShow(`Result ${key}`, patterns.find((p) => p.key === key)!.students)}
          />
        </ChartCard>
        <ChartCard
          className="xl:col-span-3"
          title="Grades in each subject"
          description="Share of each grade, with the number who took the subject on the right"
          note={rest > 0 && `${rest} smaller ${rest === 1 ? "subject isn't" : "subjects aren't"} shown`}
        >
          {main.length === 0 ? (
            <Empty>No subject has {SMALL_GROUP} students here yet</Empty>
          ) : (
            <>
              <Legend items={GRADE_SWATCHES} />
              <StackedRows
                scale="share"
                swatches={GRADE_SWATCHES}
                onShow={onShow}
                rows={main.map((r) => ({ key: r.key, label: r.label, parts: r.byGrade, figure: count(r.total) }))}
              />
            </>
          )}
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="ICT against their other two subjects"
          description="Best or weakest means ICT beat or trailed both of the others"
          note="Students absent for any subject are left out"
        >
          {against.length === 0 ? (
            <Empty>No students with three grades here yet</Empty>
          ) : (
            <>
              <Legend items={AGAINST} />
              <StackedRows
                scale="share"
                swatches={AGAINST}
                onShow={onShow}
                rows={against.map((g) => ({
                  key: g.key,
                  label: g.label,
                  parts: g.ict,
                  figure: count(g.ict.best.length + g.ict.level.length + g.ict.weakest.length),
                }))}
              />
            </>
          )}
        </ChartCard>
        <EnglishDonut row={gradesOf(students, "generalEnglishGrade")} everyone={students.length} onShow={onShow} />
      </div>
    </>
  );
}

const config = Object.fromEntries(GRADE_SWATCHES.map((g) => [g.key, { label: g.label, color: g.color }])) satisfies ChartConfig;

function EnglishDonut({ row, everyone, onShow }: { row: GradeRow; everyone: number; onShow: ShowStudents }) {
  const reduceMotion = useReducedMotion();
  const data = GRADE_SWATCHES.map((g) => ({ ...g, value: row.byGrade[g.key as (typeof INSIGHT_GRADES)[number]].length })).filter((d) => d.value > 0);
  const passed = row.total - row.byGrade.F.length - row.byGrade.AB.length;
  const sat = row.total - row.byGrade.AB.length;
  const missing = everyone - row.total;
  const open = (key: string, label: string) => onShow(`General English, ${label}`, row.byGrade[key as (typeof INSIGHT_GRADES)[number]]);

  return (
    <ChartCard
      title="General English"
      description="Grades in the General English paper"
      note={missing > 0 && `${studentsText(missing)} left out: no General English grade saved`}
    >
      {row.total === 0 ? (
        <Empty>No General English grades yet</Empty>
      ) : (
        <div className="grid items-center gap-4 sm:grid-cols-2">
          <ChartContainer config={config} className="mx-auto aspect-square h-[210px]">
            <PieChart accessibilityLayer={false}>
              <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" />} />
              <Pie
                data={data}
                dataKey="value"
                nameKey="key"
                innerRadius={62}
                outerRadius={92}
                paddingAngle={2}
                strokeWidth={0}
                isAnimationActive={!reduceMotion}
                onClick={(_, i) => open(data[i].key, data[i].label)}
                className="cursor-pointer"
              >
                {data.map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
                <Label
                  content={({ viewBox }) => {
                    if (!viewBox || !("cx" in viewBox)) return null;
                    const { cx, cy } = viewBox as { cx: number; cy: number };
                    return (
                      <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
                        <tspan x={cx} y={cy - 4} className="fill-foreground text-2xl font-medium tabular-nums">
                          {sat === 0 ? "–" : sat >= SMALL_GROUP ? `${Math.round((passed / sat) * 100)}%` : count(passed)}
                        </tspan>
                        <tspan x={cx} y={cy + 17} className="fill-muted-foreground text-xs">
                          {sat === 0 ? "All absent" : "passed"}
                        </tspan>
                      </text>
                    );
                  }}
                />
              </Pie>
            </PieChart>
          </ChartContainer>
          <ul className="space-y-0.5">
            {data.map((d) => (
              <li key={d.key}>
                <button
                  type="button"
                  onClick={() => open(d.key, d.label)}
                  className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2"
                >
                  <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: d.color }} />
                  {d.label}
                  <span className="ml-auto font-mono tabular-nums">{count(d.value)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
