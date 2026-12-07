"use client";

import { useMemo, useState } from "react";
import { SearchIcon, ShuffleIcon } from "lucide-react";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AlAnalyticsSummary } from "@/lib/al-results/analytics";
import type { AlStudent } from "@/lib/al-results/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const QUIET_HEAD = "[&_th]:normal-case [&_th]:tracking-normal";
const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" };
const TOOLTIP_STYLE = { borderRadius: "8px", fontSize: "12px", background: "var(--popover)", border: "1px solid var(--border)" };

/** A stat tile: a label, one figure and what it compares to. */
function Figure({ label, value, accent, children }: { label: string; value: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn("text-2xl font-medium tabular-nums", accent && "text-primary")}>{value}</p>
      <p className="text-muted-foreground text-xs tabular-nums">{children}</p>
    </Card>
  );
}

const rank = (prefix: string, n: number | null) => (n ? `${prefix} ${n.toLocaleString()}` : "–");

export function AlAnalyticsPanel({
  analytics,
  onSelectStudent,
}: {
  analytics: AlAnalyticsSummary;
  onSelectStudent: (student: AlStudent) => void;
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
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Figure label="Results collected" value={analytics.collectedCount.toLocaleString()}>
          {analytics.completionPct}% of {analytics.totalStudents.toLocaleString()}
        </Figure>
        <Figure label="ICT A grades" value={analytics.ictACount.toLocaleString()} accent>
          {analytics.ictARate}% of {analytics.ictRecordedCount.toLocaleString()} ICT results
        </Figure>
        <Figure label="ICT pass rate" value={`${analytics.ictPassRate}%`}>
          B {analytics.ictBCount} · C {analytics.ictCCount} · S {analytics.ictSCount}
        </Figure>
        <Figure label="Three A passes" value={analytics.threeACount.toLocaleString()}>
          All three subjects A
        </Figure>
        <Figure label="Island top 100" value={analytics.islandTop100Count.toLocaleString()}>
          {analytics.districtTop10Count} in a district top 10
        </Figure>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">ICT grades</CardTitle>
            <CardDescription>
              {analytics.ictRecordedCount > 0
                ? `${analytics.ictRecordedCount.toLocaleString()} ${analytics.ictRecordedCount === 1 ? "student" : "students"} with an ICT grade`
                : "Grades show here once results are recorded"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.ictGrades} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="grade" tickLine={false} axisLine={false} tick={AXIS_TICK} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} />
                  <Tooltip
                    cursor={{ fill: "var(--muted)" }}
                    formatter={(value) => [`${value} students`, "Students"]}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {analytics.ictGrades.map((entry) => (
                      <Cell key={entry.grade} fill={entry.grade === "A" ? "var(--primary)" : "var(--muted-foreground)"} fillOpacity={entry.grade === "A" ? 1 : 0.35} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">Results by stream</CardTitle>
            <CardDescription>Collected results and ICT A grades in each stream</CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.byStream.length === 0 ? (
              <div className="text-muted-foreground flex h-60 items-center justify-center text-sm">
                No stream results yet
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.byStream.slice(0, 7)} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} />
                    <YAxis type="category" dataKey="label" width={135} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
                    <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="collected" name="Collected" fill="var(--muted-foreground)" fillOpacity={0.35} radius={[0, 4, 4, 0]} barSize={14} />
                    <Bar dataKey="ictA" name="ICT A" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Shy & District Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">By attempt</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table className={QUIET_HEAD}>
              <TableHeader>
                <TableRow>
                  <TableHead>Shy</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">ICT A</TableHead>
                  <TableHead className="text-right">Best island rank</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.byShy.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium">{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.collected.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.ictA}
                      {row.collected > 0 && <span className="text-muted-foreground ml-1 text-xs">{row.ictARate}%</span>}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm tabular-nums">{rank("IR", row.bestIslandRank)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">By district</CardTitle>
          </CardHeader>
          <CardContent className="max-h-72 overflow-y-auto p-0">
            <Table className={QUIET_HEAD}>
              <TableHeader>
                <TableRow>
                  <TableHead>District</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">ICT A</TableHead>
                  <TableHead className="text-right">Best district rank</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.byDistrict.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium">{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.collected.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.ictA}</TableCell>
                    <TableCell className="text-right font-mono text-sm tabular-nums">{rank("DR", row.bestDistrictRank)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Top Performers Leaderboard */}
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
