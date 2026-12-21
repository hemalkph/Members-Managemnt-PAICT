"use client";

import { useMemo } from "react";
import { Cell, Label, Pie, PieChart } from "recharts";
import { useReducedMotion } from "motion/react";
import { CheckingBreakdown, TopResults } from "@/components/al-results/al-analytics-panel";
import { GradeTile } from "@/components/al-results/grade-tile";
import { InsightCards } from "@/components/beautiful-ui/insight-cards";
import { LazyTrendChart } from "@/components/charts/lazy";
import { RankedBars } from "@/components/charts/ranked-bars";
import { FigureStrip } from "@/components/fx/figure-strip";
import CountUp from "@/components/reactbits/count-up";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { AlAnalyticsSummary } from "@/lib/al-results/analytics";
import type { AlStudentFilters } from "@/lib/al-results/filters";
import { alFindings, alResultsByHour, alStreamGrades, STREAM_GRADES } from "@/lib/al-results/live-stats";
import type { AlStudent } from "@/lib/al-results/types";

// The app's chart colours in fixed order, one per grade, so a grade keeps its colour everywhere.
const GRADE_COLOR: Record<string, string> = {
  A: "var(--chart-1)",
  B: "var(--chart-2)",
  C: "var(--chart-3)",
  S: "var(--chart-5)",
  F: "var(--destructive)",
  AB: "var(--muted-foreground)",
};

/**
 * The Analytics tab. Everything reads the deferred students, so a live save re-draws the
 * charts inside a transition and never holds up typing.
 */
export function AnalyticsLivePanel({
  analytics,
  students,
  onSelectStudent,
  onShowStudents,
}: {
  analytics: AlAnalyticsSummary;
  students: AlStudent[];
  /** Left out on the no-login progress page, where nothing opens. */
  onSelectStudent?: (student: AlStudent) => void;
  /** Opens the Students tab with these filters. Left out on the progress page. */
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
}) {
  const findings = useMemo(() => alFindings(analytics), [analytics]);

  return (
    <div className="space-y-4">
      <CollectedCard analytics={analytics} students={students} />

      <FigureStrip
        items={[
          {
            label: "ICT A grades",
            value: analytics.ictACount.toLocaleString(),
            accent: true,
            note: `${analytics.ictARate}% of ${analytics.ictRecordedCount.toLocaleString()} ICT results`,
          },
          { label: "ICT pass rate", value: `${analytics.ictPassRate}%`, note: `A to S, ${analytics.ictFCount.toLocaleString()} F` },
          { label: "Three A passes", value: analytics.threeACount.toLocaleString(), note: "All three subjects A" },
          {
            label: "Island top 100",
            value: analytics.islandTop100Count.toLocaleString(),
            note: `${analytics.districtTop10Count.toLocaleString()} in a district top 10`,
          },
        ]}
      />

      {findings.length > 0 && (
        <InsightCards
          label="What the numbers say"
          items={findings.map((f) => ({
            text: f.text,
            base: f.base,
            onSelect: onShowStudents && (() => onShowStudents(f.filter)),
          }))}
        />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <IctDonut analytics={analytics} onShowStudents={onShowStudents} />
        <StreamGrades students={students} onShowStudents={onShowStudents} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="gap-4 lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base font-medium">Districts</CardTitle>
            <CardDescription>
              Top 10 by results collected, with ICT A grades in blue{onShowStudents ? ". Open one to see its students" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RankedBars
              limit={10}
              head={["District", "ICT A of results"]}
              empty="No results recorded yet"
              rows={analytics.byDistrict
                .filter((d) => d.collected > 0)
                .slice(0, 10)
                .map((d) => ({
                  key: d.label,
                  label: d.label,
                  value: d.collected,
                  accent: d.ictA,
                  figure: `${d.ictA.toLocaleString()} of ${d.collected.toLocaleString()}`,
                  sub: `${d.ictARate}% ICT A`,
                }))}
              onSelect={onShowStudents && ((district) => onShowStudents({ district }))}
            />
          </CardContent>
        </Card>
        <CheckingBreakdown className="lg:col-span-5" analytics={analytics} onShowStudents={onShowStudents} />
      </div>

      <TopResults analytics={analytics} onSelectStudent={onSelectStudent} />
    </div>
  );
}

/** The main chart: the running total over the batch, with today's last 12 hours under it. */
function CollectedCard({ analytics, students }: { analytics: AlAnalyticsSummary; students: AlStudent[] }) {
  const hours = useMemo(() => alResultsByHour(students, new Date()), [students]);
  const peak = Math.max(1, ...hours.map((h) => h.count));
  const last12 = hours.reduce((n, h) => n + h.count, 0);

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="space-y-1">
          <CardTitle className="text-base font-medium">Results collected</CardTitle>
          <p className="flex items-baseline gap-2">
            <CountUp to={analytics.collectedCount} duration={0.6} className="text-4xl font-medium tabular-nums" />
            <span className="text-muted-foreground text-sm tabular-nums">
              of {analytics.totalStudents.toLocaleString()} students · {analytics.completionPct}%
            </span>
          </p>
        </div>
        <p className="text-muted-foreground text-sm tabular-nums">
          <span className="text-foreground font-medium">+{analytics.collectedLast7Days.toLocaleString()}</span> in the last 7 days
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <LazyTrendChart
          days={analytics.collectionByDay}
          dayLabel="that day"
          totalLabel="in all"
          empty="The line starts when the team records the first result"
        />
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs">
            Last 12 hours <span className="text-foreground tabular-nums">{last12.toLocaleString()}</span>
          </p>
          <ol className="grid h-14 grid-cols-12 items-end gap-1" aria-label="Results saved in each of the last 12 hours">
            {hours.map((h, i) => (
              <li key={h.hour} className="group relative flex h-full flex-col justify-end">
                <span
                  className={i === hours.length - 1 ? "bg-primary rounded-t-[4px]" : "bg-muted-foreground/35 rounded-t-[4px]"}
                  style={{ height: h.count > 0 ? `${Math.max(8, (h.count / peak) * 100)}%` : 2 }}
                />
                <span className="sr-only">
                  {h.hour}, {h.count} results
                </span>
                <span
                  aria-hidden
                  className="bg-popover text-popover-foreground pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-md border px-2 py-1 text-xs whitespace-nowrap tabular-nums opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                >
                  {h.hour} · {h.count}
                </span>
              </li>
            ))}
          </ol>
          <div className="text-muted-foreground flex justify-between font-mono text-[11px] tabular-nums">
            <span>{hours[0]?.hour}</span>
            <span>Now</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function IctDonut({
  analytics,
  onShowStudents,
}: {
  analytics: AlAnalyticsSummary;
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
}) {
  const reduceMotion = useReducedMotion();
  const grades = analytics.ictGrades;
  const shown = grades.filter((g) => g.count > 0);
  const config: ChartConfig = Object.fromEntries(grades.map((g) => [g.grade, { label: `ICT ${g.grade}`, color: GRADE_COLOR[g.grade] }]));

  return (
    <Card className="gap-4 lg:col-span-5">
      <CardHeader>
        <CardTitle className="text-base font-medium">ICT grades</CardTitle>
        <CardDescription>
          {analytics.ictRecordedCount > 0
            ? `${analytics.ictRecordedCount.toLocaleString()} ${analytics.ictRecordedCount === 1 ? "student" : "students"} with an ICT grade`
            : "Grades show here once results are recorded"}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ChartContainer config={config} className="mx-auto aspect-square w-full max-w-[220px]">
          <PieChart>
            {shown.length > 0 && <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="grade" />} />}
            <Pie
              data={shown.length > 0 ? shown : [{ grade: "none", count: 1 }]}
              dataKey="count"
              nameKey="grade"
              innerRadius="62%"
              stroke="var(--card)"
              // One slice has no neighbour to separate from; its border would draw a seam.
              strokeWidth={shown.length > 1 ? 2 : 0}
              isAnimationActive={!reduceMotion}
            >
              {(shown.length > 0 ? shown : [{ grade: "none" }]).map((g) => (
                <Cell key={g.grade} fill={GRADE_COLOR[g.grade] ?? "var(--muted)"} />
              ))}
              <Label
                content={({ viewBox }) =>
                  viewBox && "cx" in viewBox && "cy" in viewBox ? (
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                      <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-medium">
                        {analytics.ictARate}%
                      </tspan>
                      <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 20} className="fill-muted-foreground text-xs">
                        ICT A
                      </tspan>
                    </text>
                  ) : null
                }
              />
            </Pie>
          </PieChart>
        </ChartContainer>
        <ul className="space-y-1">
          {grades.map((g) => (
            <li key={g.grade}>
              {(() => {
                const body = (
                  <>
                    <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: GRADE_COLOR[g.grade] }} />
                    <span className="flex-1">ICT {g.grade}</span>
                    <span className="font-mono tabular-nums">{g.count.toLocaleString()}</span>
                    <span className="text-muted-foreground w-12 text-right font-mono text-xs tabular-nums">{g.pct}%</span>
                  </>
                );
                const row = "flex h-8 w-full items-center gap-3 rounded-md px-2 text-left text-sm";
                return onShowStudents ? (
                  <button
                    type="button"
                    onClick={() => onShowStudents({ ict: g.grade })}
                    className={`hover:bg-muted focus-visible:ring-ring/50 outline-none focus-visible:ring-2 ${row}`}
                  >
                    {body}
                  </button>
                ) : (
                  <div className={row}>{body}</div>
                );
              })()}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Streams down, ICT grades across. A cell's shade is its share of the stream, so streams of any size compare. */
function StreamGrades({
  students,
  onShowStudents,
}: {
  students: AlStudent[];
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
}) {
  const rows = useMemo(() => alStreamGrades(students).slice(0, 8), [students]);

  return (
    <Card className="gap-4 lg:col-span-7">
      <CardHeader>
        <CardTitle className="text-base font-medium">Grades by stream</CardTitle>
        <CardDescription>ICT grades in each stream. Darker means a bigger share of that stream</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">No ICT grades recorded yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] border-separate border-spacing-1 text-sm">
              <thead>
                <tr className="text-muted-foreground text-xs">
                  <th className="text-left font-normal">Stream</th>
                  {STREAM_GRADES.map((g) => (
                    <th key={g} className="w-12 font-normal">
                      <GradeTile grade={g} />
                    </th>
                  ))}
                  <th className="w-12 text-right font-normal">All</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.stream}>
                    <th scope="row" className="max-w-40 truncate pr-2 text-left font-normal">
                      {r.stream}
                    </th>
                    {STREAM_GRADES.map((g) => {
                      const share = r.total > 0 ? r.counts[g] / r.total : 0;
                      const strong = share >= 0.45;
                      return (
                        <td key={g} className="p-0">
                          {(() => {
                            const title = `${r.stream}, ICT ${g}: ${r.counts[g]} of ${r.total} (${Math.round(share * 100)}%)`;
                            const style = {
                              backgroundColor: `color-mix(in oklch, var(--primary) ${Math.round(8 + share * 80)}%, transparent)`,
                              color: strong ? "var(--primary-foreground)" : undefined,
                            };
                            const text = r.counts[g] > 0 ? r.counts[g].toLocaleString() : "";
                            if (!onShowStudents) {
                              return (
                                <div
                                  title={title}
                                  className="flex h-9 w-full items-center justify-center rounded-md font-mono text-xs tabular-nums"
                                  style={style}
                                >
                                  {text}
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                title={title}
                                aria-label={`${r.stream}, ICT ${g}: ${r.counts[g]} of ${r.total}`}
                                disabled={r.counts[g] === 0}
                                onClick={() =>
                                  onShowStudents({ search: r.stream === "Not given" ? "" : r.stream, ict: g })
                                }
                                className="focus-visible:ring-ring/50 h-9 w-full rounded-md font-mono text-xs tabular-nums outline-none focus-visible:ring-2 disabled:cursor-default"
                                style={style}
                              >
                                {text}
                              </button>
                            );
                          })()}
                        </td>
                      );
                    })}
                    <td className="text-muted-foreground text-right font-mono text-xs tabular-nums">{r.total.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
