"use client";

import { useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";
import { GradeTile } from "@/components/al-results/grade-tile";
import type { AlAnalyticsSummary } from "@/lib/al-results/analytics";
import type { AlStudentFilters } from "@/lib/al-results/filters";
import { CHECK_STATUS_META, type AlStudent } from "@/lib/al-results/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const STATUS_FILL = {
  success: "bg-success",
  info: "bg-primary",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground/30",
} as const;

const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const rank = (prefix: string, n: number | null) => (n ? `${prefix} ${n.toLocaleString()}` : "–");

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

/** How the whole group splits across checking statuses; a row opens those students. */
export function CheckingBreakdown({
  analytics,
  onShowStudents,
  className,
}: {
  analytics: AlAnalyticsSummary;
  onShowStudents?: (filters: Partial<AlStudentFilters>) => void;
  className?: string;
}) {
  const rows = analytics.statusCounts.filter((s) => s.count > 0);
  return (
    <Card className={cn("gap-4", className)}>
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
              {(() => {
                const row = "flex h-9 w-full items-center gap-3 rounded-md px-2 text-left text-sm";
                const body = (
                  <>
                    <span
                      className={cn("size-2 shrink-0 rounded-full", STATUS_FILL[CHECK_STATUS_META[r.status].tone])}
                    />
                    <span className="flex-1 truncate">{CHECK_STATUS_META[r.status].label}</span>
                    <span className="font-mono tabular-nums">{r.count.toLocaleString()}</span>
                    <span className="text-muted-foreground w-12 text-right font-mono text-xs tabular-nums">
                      {pctOf(r.count, analytics.totalStudents)}%
                    </span>
                  </>
                );
                return onShowStudents ? (
                  <button
                    type="button"
                    onClick={() => onShowStudents({ status: r.status })}
                    className={cn(
                      "hover:bg-muted focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-2",
                      row,
                    )}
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

/** The best results in the batch, with a search and an ICT filter. A row opens the student. */
export function TopResults({
  analytics,
  onSelectStudent,
}: {
  analytics: AlAnalyticsSummary;
  /** Left out on the no-login progress page, where rows don't open. */
  onSelectStudent?: (student: AlStudent) => void;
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
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base font-medium">Top results</CardTitle>
          <CardDescription>
            Sorted by island rank, then Z-score, then district rank{onSelectStudent ? ". Open a row to see the student" : ""}
          </CardDescription>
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
            <Table>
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
                    className={onSelectStudent ? "cursor-pointer" : undefined}
                    onClick={onSelectStudent && (() => onSelectStudent(s))}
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
  );
}
