"use client";

import { useMemo, useState } from "react";
import {
  AwardIcon,
  BarChart3Icon,
  CheckCircle2Icon,
  CrownIcon,
  MapPinIcon,
  MedalIcon,
  SearchIcon,
  TrophyIcon,
  UsersIcon,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AlAnalyticsSummary } from "@/lib/al-results/analytics";
import type { AlStudent } from "@/lib/al-results/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const GRADE_COLORS: Record<string, string> = {
  A: "#16a34a",
  B: "#2563eb",
  C: "#7c3aed",
  S: "#d97706",
  F: "#dc2626",
  AB: "#64748b",
};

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
      {/* Highlight cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <CheckCircle2Icon className="text-primary size-3.5" />
            Results collected
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{analytics.collectedCount.toLocaleString()}</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            {analytics.completionPct}% of {analytics.totalStudents.toLocaleString()}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <AwardIcon className="text-emerald-600 size-3.5" />
            ICT &ldquo;A&rdquo; Grades
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {analytics.ictACount.toLocaleString()}
          </p>
          <p className="text-muted-foreground text-xs tabular-nums">
            {analytics.ictARate}% of {analytics.ictRecordedCount} ICT results
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <BarChart3Icon className="text-blue-600 size-3.5" />
            ICT Pass Rate (A–S)
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{analytics.ictPassRate}%</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            B: {analytics.ictBCount} · C: {analytics.ictCCount} · S: {analytics.ictSCount}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <CrownIcon className="text-amber-500 size-3.5" />
            3A Achievers
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{analytics.threeACount.toLocaleString()}</p>
          <p className="text-muted-foreground text-xs">All 3 subjects &ldquo;A&rdquo;</p>
        </Card>

        <Card className="p-4">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <TrophyIcon className="text-violet-600 size-3.5" />
            Top Ranks
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{analytics.islandTop100Count.toLocaleString()}</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            Island Top 100 · {analytics.districtTop10Count} District Top 10
          </p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">ICT Grade Breakdown</CardTitle>
            <CardDescription>
              {analytics.ictRecordedCount > 0
                ? `${analytics.ictRecordedCount.toLocaleString()} students with ICT grade recorded`
                : "Record results to see the live ICT grade chart"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.ictGrades} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" vertical={false} />
                  <XAxis dataKey="grade" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(value) => [`${value} students`, "Count"]}
                    contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {analytics.ictGrades.map((entry) => (
                      <Cell key={entry.grade} fill={GRADE_COLORS[entry.grade] ?? "#3b82f6"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Results by Subject Stream</CardTitle>
            <CardDescription>Total collected vs ICT &ldquo;A&rdquo; grades per stream</CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.byStream.length === 0 ? (
              <div className="text-muted-foreground flex h-60 items-center justify-center text-sm">
                No stream results recorded yet.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.byStream.slice(0, 7)} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="label" width={135} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ borderRadius: "8px", fontSize: "12px" }} />
                    <Bar dataKey="collected" name="Collected" fill="#6366f1" radius={[0, 4, 4, 0]} barSize={14} />
                    <Bar dataKey="ictA" name='ICT "A"' fill="#16a34a" radius={[0, 4, 4, 0]} barSize={14} />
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
            <CardTitle className="text-base">Performance by Shy (Attempt)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shy</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">ICT &ldquo;A&rdquo;</TableHead>
                  <TableHead className="text-right">Best Island</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.byShy.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium">{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.collected.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{row.ictA}</span>
                      {row.collected > 0 && (
                        <span className="text-muted-foreground ml-1 text-xs">({row.ictARate}%)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.bestIslandRank ? `#${row.bestIslandRank.toLocaleString()}` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <MapPinIcon className="size-4" />
              District Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-72 overflow-y-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>District</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead className="text-right">ICT &ldquo;A&rdquo;</TableHead>
                  <TableHead className="text-right">Best DR</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.byDistrict.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium">{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.collected.toLocaleString()}</TableCell>
                    <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {row.ictA}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.bestDistrictRank ? `#${row.bestDistrictRank.toLocaleString()}` : "—"}
                    </TableCell>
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
            <CardTitle className="flex items-center gap-2 text-base">
              <MedalIcon className="text-amber-500 size-4.5" />
              Top Performers Leaderboard
            </CardTitle>
            <CardDescription>Ranked by Island Rank → Z-Score → District Rank. Click any row to inspect or message.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <SearchIcon className="text-muted-foreground absolute left-2.5 top-2.5 size-3.5" />
              <Input
                value={leaderSearch}
                onChange={(e) => setLeaderSearch(e.target.value)}
                placeholder="Filter name, school, district…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select value={leaderIctFilter} onValueChange={setLeaderIctFilter}>
              <SelectTrigger className="h-8 w-32 text-xs">
                <SelectValue placeholder="ICT Grade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All ICT grades</SelectItem>
                <SelectItem value="A">ICT: A</SelectItem>
                <SelectItem value="B">ICT: B</SelectItem>
                <SelectItem value="C">ICT: C</SelectItem>
                <SelectItem value="S">ICT: S</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredTop.length === 0 ? (
            <p className="text-muted-foreground p-8 text-center text-sm">No collected results match this filter yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Stream</TableHead>
                    <TableHead>ICT</TableHead>
                    <TableHead>Result</TableHead>
                    <TableHead className="text-right">Z-Score</TableHead>
                    <TableHead className="text-right">District Rank</TableHead>
                    <TableHead className="text-right">Island Rank</TableHead>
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
                          {[s.school, s.district].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{s.stream || "—"}</TableCell>
                      <TableCell>
                        {s.ictGrade ? (
                          <Badge
                            variant={s.ictGrade === "A" ? "default" : "secondary"}
                            className={s.ictGrade === "A" ? "bg-emerald-600 text-white hover:bg-emerald-600" : ""}
                          >
                            {s.ictGrade}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">{s.resultSummary || "—"}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {s.zScore !== null ? s.zScore.toFixed(4) : "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {s.districtRank ? `#${s.districtRank.toLocaleString()}` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-primary tabular-nums">
                        {s.islandRank ? `#${s.islandRank.toLocaleString()}` : "—"}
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
          <CardTitle className="flex items-center gap-2 text-base">
            <UsersIcon className="size-4.5" />
            Team Checking Progress
          </CardTitle>
          <CardDescription>Live breakdown of students assigned to and checked by each team member.</CardDescription>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={onOpenDistribute}
            className="text-primary text-xs font-semibold hover:underline"
          >
            Auto-split unassigned students →
          </button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {analytics.teamProgress.length === 0 ? (
          <p className="text-muted-foreground p-8 text-center text-sm">
            No team members have been assigned students yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Team member</TableHead>
                <TableHead className="text-right">Assigned</TableHead>
                <TableHead className="text-right">Pending</TableHead>
                <TableHead className="text-right">Found</TableHead>
                <TableHead className="text-right">Total Recorded</TableHead>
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
                  <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {m.found.toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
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
