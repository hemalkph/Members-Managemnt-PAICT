"use client";

import { useMemo, useState } from "react";
import { ChevronRightIcon, SearchIcon, ShuffleIcon } from "lucide-react";
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { GradeTile } from "@/components/al-results/grade-tile";
import type { AlAnalyticsSummary, CollectionDayStat, GroupResultStat } from "@/lib/al-results/analytics";
import type { AlStudentFilters } from "@/lib/al-results/filters";
import { CHECK_STATUS_META, type AlStudent } from "@/lib/al-results/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const QUIET_HEAD = "[&_th]:normal-case [&_th]:tracking-normal";
const AXIS_TICK = { fontSize: 11, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" };

const STATUS_FILL = {
  success: "bg-success",
  info: "bg-primary",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground/30",
} as const;

// One accent: A carries the brand blue, the pass grades step down in grey, F reads as a fail.
const GRADE_FILL: Record<string, string> = {
  A: "bg-primary",
  B: "bg-muted-foreground/70",
  C: "bg-muted-foreground/50",
  S: "bg-muted-foreground/30",
  F: "bg-destructive/70",
  AB: "bg-muted-foreground/15",
};

const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const rank = (prefix: string, n: number | null) => (n ? `${prefix} ${n.toLocaleString()}` : "–");

/** A figure in the summary strip: a label, one number and what it compares to. */
function Figure({ label, value, accent, children }: { label: string; value: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1 p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn("text-2xl font-medium tabular-nums", accent && "text-primary")}>{value}</p>
      <p className="text-muted-foreground text-xs tabular-nums">{children}</p>
    </div>
  );
}

/** A thin share bar made of segments, each sized by its count. */
function ShareBar({ parts, label }: { parts: { key: string; count: number; className: string }[]; label: string }) {
  const total = parts.reduce((n, p) => n + p.count, 0);
  return (
    <div className="bg-muted flex h-3 w-full overflow-hidden rounded-full" role="img" aria-label={label}>
      {total > 0 &&
        parts
          .filter((p) => p.count > 0)
          .map((p) => <span key={p.key} className={cn("h-full", p.className)} style={{ width: `${(p.count / total) * 100}%` }} />)}
    </div>
  );
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: CollectionDayStat }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-popover rounded-lg border px-3 py-2 text-xs shadow-sm">
      <p className="font-medium">{shortDate(d.date)}</p>
      <p className="text-muted-foreground mt-1 tabular-nums">
        {d.count.toLocaleString()} that day · {d.total.toLocaleString()} in all
      </p>
    </div>
  );
}

/** Results collected over the last 30 days: the running total as a line, each day as a quiet bar. */
function CollectionTrend({ analytics }: { analytics: AlAnalyticsSummary }) {
  const days = analytics.collectionByDay;
  const peakDay = Math.max(1, ...days.map((d) => d.count));
  const hasAny = days.some((d) => d.total > 0);

  return (
    <Card className="gap-4 lg:col-span-8">
      <CardHeader className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="space-y-1">
          <CardTitle className="text-base font-medium">Results collected</CardTitle>
          <p className="flex items-baseline gap-2">
            <span className="text-4xl font-medium tabular-nums">{analytics.collectedCount.toLocaleString()}</span>
            <span className="text-muted-foreground text-sm tabular-nums">
              of {analytics.totalStudents.toLocaleString()} students · {analytics.completionPct}%
            </span>
          </p>
        </div>
        <p className="text-muted-foreground text-sm tabular-nums">
          <span className="text-foreground font-medium">+{analytics.collectedLast7Days.toLocaleString()}</span> in the last 7
          days
        </p>
      </CardHeader>
      <CardContent>
        {hasAny ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={days} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDate}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  minTickGap={28}
                />
                <YAxis yAxisId="total" allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={48} />
                <YAxis yAxisId="day" hide domain={[0, peakDay * 3]} />
                <Tooltip content={<TrendTooltip />} cursor={{ stroke: "var(--border)" }} />
                <Bar yAxisId="day" dataKey="count" fill="var(--muted-foreground)" fillOpacity={0.3} radius={[2, 2, 0, 0]} maxBarSize={10} />
                <Area
                  yAxisId="total"
                  type="monotone"
                  dataKey="total"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  fill="var(--primary)"
                  fillOpacity={0.08}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-muted-foreground flex h-64 items-center justify-center text-sm">
            The line starts when the team records the first result
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** How the whole group splits across checking statuses; a row opens those students. */
function CheckingBreakdown({
  analytics,
  onShowStudents,
}: {
  analytics: AlAnalyticsSummary;
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
}) {
  const rows = analytics.statusCounts.filter((s) => s.count > 0);
  return (
    <Card className="gap-4 lg:col-span-4">
      <CardHeader>
        <CardTitle className="text-base font-medium">Where checking stands</CardTitle>
        <CardDescription>All {analytics.totalStudents.toLocaleString()} students in this group</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ShareBar
          label="Students by checking status"
          parts={rows.map((r) => ({ key: r.status, count: r.count, className: STATUS_FILL[CHECK_STATUS_META[r.status].tone] }))}
        />
        <ul className="-mx-2 space-y-0.5">
          {rows.map((r) => (
            <li key={r.status}>
              <button
                type="button"
                disabled={!onShowStudents}
                onClick={() => onShowStudents?.({ status: r.status })}
                className="hover:bg-muted focus-visible:ring-ring/50 flex h-9 w-full items-center gap-3 rounded-md px-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none"
              >
                <span className={cn("size-2 shrink-0 rounded-full", STATUS_FILL[CHECK_STATUS_META[r.status].tone])} />
                <span className="flex-1 truncate">{CHECK_STATUS_META[r.status].label}</span>
                <span className="font-mono tabular-nums">{r.count.toLocaleString()}</span>
                <span className="text-muted-foreground w-12 text-right font-mono text-xs tabular-nums">
                  {pctOf(r.count, analytics.totalStudents)}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function IctGrades({ analytics }: { analytics: AlAnalyticsSummary }) {
  const grades = analytics.ictGrades;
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
      <CardContent className="space-y-4">
        <ShareBar
          label="Share of each ICT grade"
          parts={grades.map((g) => ({ key: g.grade, count: g.count, className: GRADE_FILL[g.grade] ?? "bg-muted-foreground/30" }))}
        />
        <ul className="space-y-2">
          {grades.map((g) => (
            <li key={g.grade} className="flex items-center gap-3 text-sm">
              <GradeTile grade={g.grade} />
              <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                <div className={cn("h-full rounded-full", GRADE_FILL[g.grade])} style={{ width: `${g.pct}%` }} />
              </div>
              <span className="w-10 text-right font-mono tabular-nums">{g.count.toLocaleString()}</span>
              <span className="text-muted-foreground w-12 text-right font-mono text-xs tabular-nums">{g.pct}%</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** A ranked list with a thin bar: collected out of the group, and how many ICT A grades. */
function RankedGroups({
  title,
  description,
  rows,
  barOf,
  onSelect,
  className,
}: {
  title: string;
  description: string;
  rows: GroupResultStat[];
  barOf: "total" | "collected";
  onSelect?: (label: string) => void;
  className?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? rows : rows.slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => (barOf === "total" ? r.total : r.collected)));

  return (
    <Card className={cn("gap-4", className)}>
      <CardHeader>
        <CardTitle className="text-base font-medium">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">Nothing recorded yet</p>
        ) : (
          <>
            <div className="text-muted-foreground mb-2 flex items-center gap-3 px-2 text-xs">
              <span className="flex-1">{barOf === "total" ? "Collected of all students" : "Results collected"}</span>
              <span className="w-20 text-right">{barOf === "total" ? "Collected" : "Results"}</span>
              <span className="w-12 text-right">ICT A</span>
            </div>
            <ul className="-mx-0 space-y-0.5">
              {visible.map((r) => {
                const base = barOf === "total" ? r.total : r.collected;
                return (
                  <li key={r.label}>
                    <button
                      type="button"
                      disabled={!onSelect}
                      onClick={() => onSelect?.(r.label)}
                      className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none"
                    >
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="block truncate">{r.label}</span>
                        <span className="bg-muted relative block h-1.5 overflow-hidden rounded-full" style={{ width: `${Math.max(8, (base / max) * 100)}%` }}>
                          <span
                            className="bg-muted-foreground/50 absolute inset-y-0 left-0 rounded-full"
                            style={{ width: `${barOf === "total" ? pctOf(r.collected, r.total) : 100}%` }}
                          />
                          <span
                            className="bg-primary absolute inset-y-0 left-0 rounded-full"
                            style={{ width: `${pctOf(r.ictA, base)}%` }}
                          />
                        </span>
                      </span>
                      <span className="w-20 text-right font-mono tabular-nums">
                        {barOf === "total" ? `${r.collected.toLocaleString()}/${r.total.toLocaleString()}` : r.collected.toLocaleString()}
                      </span>
                      <span className="w-12 text-right font-mono tabular-nums">{r.ictA.toLocaleString()}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {rows.length > 8 && (
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground mt-2" onClick={() => setShowAll((v) => !v)}>
                <ChevronRightIcon className={cn("transition-transform", showAll && "rotate-90")} />
                {showAll ? "Show fewer" : `Show all ${rows.length}`}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function AlAnalyticsPanel({
  analytics,
  onSelectStudent,
  onShowStudents,
}: {
  analytics: AlAnalyticsSummary;
  onSelectStudent: (student: AlStudent) => void;
  /** Opens the Students tab with these filters. */
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
}) {
  const [leaderSearch, setLeaderSearch] = useState("");
  const [leaderIctFilter, setLeaderIctFilter] = useState("__all__");

  const filteredTop = useMemo(() => {
    const q = leaderSearch.trim().toLowerCase();
    return analytics.topPerformers.filter((s) => {
      if (leaderIctFilter !== "__all__" && s.ictGrade !== leaderIctFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.school.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.stream.toLowerCase().includes(q)
      );
    });
  }, [analytics.topPerformers, leaderSearch, leaderIctFilter]);

  return (
    <div className="space-y-4">
      <Card className="grid grid-cols-2 gap-0 divide-y py-0 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <Figure label="ICT A grades" value={analytics.ictACount.toLocaleString()} accent>
          {analytics.ictARate}% of {analytics.ictRecordedCount.toLocaleString()} ICT results
        </Figure>
        <Figure label="ICT pass rate" value={`${analytics.ictPassRate}%`}>
          A to S, {analytics.ictFCount.toLocaleString()} F
        </Figure>
        <Figure label="Three A passes" value={analytics.threeACount.toLocaleString()}>
          All three subjects A
        </Figure>
        <Figure label="Island top 100" value={analytics.islandTop100Count.toLocaleString()}>
          {analytics.districtTop10Count.toLocaleString()} in a district top 10
        </Figure>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <CollectionTrend analytics={analytics} />
        <CheckingBreakdown analytics={analytics} onShowStudents={onShowStudents} />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <IctGrades analytics={analytics} />
        <RankedGroups
          className="lg:col-span-7"
          title="By district"
          description="Grey shows results collected, blue shows ICT A grades. Open a district to see its students"
          rows={analytics.byDistrict}
          barOf="total"
          onSelect={onShowStudents ? (district) => onShowStudents({ district }) : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <RankedGroups
          className="lg:col-span-6"
          title="By stream"
          description="Results collected in each stream, with ICT A grades in blue"
          rows={analytics.byStream}
          barOf="collected"
        />
        <Card className="gap-4 lg:col-span-6">
          <CardHeader>
            <CardTitle className="text-base font-medium">By attempt</CardTitle>
            <CardDescription>First, second and third shy side by side</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table className={QUIET_HEAD}>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Shy</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">ICT A</TableHead>
                  <TableHead className="pr-6 text-right">Best island rank</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.byShy.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="pl-6">{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.collected.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.ictA.toLocaleString()}</TableCell>
                    <TableCell className="pr-6 text-right font-mono text-sm tabular-nums">{rank("IR", row.bestIslandRank)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base font-medium">Top results</CardTitle>
            <CardDescription>Sorted by island rank, then Z-score, then district rank. Open a row to see the student</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <SearchIcon className="text-muted-foreground absolute left-2.5 top-2.5 size-3.5" />
              <Input
                value={leaderSearch}
                onChange={(e) => setLeaderSearch(e.target.value)}
                placeholder="Name, school or district"
                aria-label="Filter top results"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select value={leaderIctFilter} onValueChange={setLeaderIctFilter}>
              <SelectTrigger className="h-8 w-32 text-xs" aria-label="ICT grade">
                <SelectValue placeholder="ICT Grade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Any ICT grade</SelectItem>
                <SelectItem value="A">ICT A</SelectItem>
                <SelectItem value="B">ICT B</SelectItem>
                <SelectItem value="C">ICT C</SelectItem>
                <SelectItem value="S">ICT S</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredTop.length === 0 ? (
            <p className="text-muted-foreground p-8 text-center text-sm">No results match this filter</p>
          ) : (
            <div className="overflow-x-auto">
              <Table className={QUIET_HEAD}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Stream</TableHead>
                    <TableHead>ICT</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead className="text-right">Z-score</TableHead>
                    <TableHead className="text-right">Ranks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTop.map((s, idx) => (
                    <TableRow
                      key={s.id}
                      className="cursor-pointer"
                      onClick={() => onSelectStudent(s)}
                    >
                      <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">{idx + 1}</TableCell>
                      <TableCell>
                        <div className="font-medium">{s.fullName}</div>
                        <div className="text-muted-foreground text-xs">
                          {[s.school, s.district].filter(Boolean).join(" · ") || "Not given"}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{s.stream || "–"}</TableCell>
                      <TableCell>
                        <GradeTile grade={s.ictGrade} label={s.ictGrade ? `ICT ${s.ictGrade}` : "No ICT grade"} />
                      </TableCell>
                      <TableCell className="font-mono text-sm tabular-nums">{s.resultSummary || "–"}</TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums">
                        {s.zScore !== null ? s.zScore.toFixed(4) : "–"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right font-mono text-sm whitespace-nowrap tabular-nums">
                        {[s.districtRank && rank("DR", s.districtRank), s.islandRank && rank("IR", s.islandRank)]
                          .filter(Boolean)
                          .join(" · ") || "–"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function AlTeamProgressPanel({
  analytics,
  onFilterByMember,
  onOpenDistribute,
  canEdit,
}: {
  analytics: AlAnalyticsSummary;
  onFilterByMember: (memberId: string) => void;
  onOpenDistribute: () => void;
  canEdit: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base font-medium">Team progress</CardTitle>
          <CardDescription>Students assigned to and checked by each member. Open a row to see their students</CardDescription>
        </div>
        {canEdit && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenDistribute}>
            <ShuffleIcon />
            Auto-split students not assigned
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {analytics.teamProgress.length === 0 ? (
          <p className="text-muted-foreground p-8 text-center text-sm">
            No one has students assigned yet
          </p>
        ) : (
          <Table className={QUIET_HEAD}>
            <TableHeader>
              <TableRow>
                <TableHead>Team member</TableHead>
                <TableHead className="text-right">Assigned</TableHead>
                <TableHead className="text-right">Pending</TableHead>
                <TableHead className="text-right">Found</TableHead>
                <TableHead className="text-right">Checked</TableHead>
                <TableHead className="w-44">Completion</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {analytics.teamProgress.map((m) => (
                <TableRow
                  key={m.memberId}
                  className="cursor-pointer"
                  onClick={() => onFilterByMember(m.memberId)}
                >
                  <TableCell className="font-medium">{m.memberName}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.assigned.toLocaleString()}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {(m.pending + m.inProgress).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{m.found.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.checkedByCount.toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Progress value={m.completionPct} className="h-2" />
                      <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
                        {m.completionPct}%
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
