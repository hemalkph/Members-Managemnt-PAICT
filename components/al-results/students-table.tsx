"use client";

import { memo } from "react";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, UsersIcon } from "lucide-react";
import { CheckAgainButton } from "@/components/al-results/check-again-button";
import { GradeTile, StatusDot } from "@/components/al-results/grade-tile";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AlSortField } from "@/lib/al-results/filters";
import { isResultRecorded, SHY_META, type AlStudent, type AlTeamMember } from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

const COLUMNS: { field: AlSortField | null; label: string; className?: string }[] = [
  { field: "name", label: "Student" },
  { field: "shy", label: "Shy" },
  { field: "district", label: "District and school" },
  { field: "activity", label: "Activity" },
  { field: null, label: "Assigned" },
  { field: "status", label: "Status" },
  { field: "ict", label: "ICT" },
  { field: "zscore", label: "Z-score and ranks", className: "text-right" },
];

function SortHeader({
  field,
  label,
  className,
  sortField,
  sortDir,
  onSort,
}: {
  field: AlSortField | null;
  label: string;
  className?: string;
  sortField: AlSortField;
  sortDir: 1 | -1;
  onSort: (field: AlSortField) => void;
}) {
  if (!field) return <TableHead className={cn("text-muted-foreground", className)}>{label}</TableHead>;
  const active = sortField === field;
  const Icon = !active ? ArrowUpDownIcon : sortDir === 1 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <TableHead className={className} aria-sort={active ? (sortDir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className={cn(
          "hover:text-foreground focus-visible:ring-ring/50 -mx-1 inline-flex items-center gap-1.5 rounded-md px-1 py-1 outline-none transition-colors focus-visible:ring-2",
          active ? "text-foreground" : "text-muted-foreground",
          className?.includes("text-right") && "flex-row-reverse",
        )}
      >
        {label}
        <Icon className={cn("size-3.5", !active && "opacity-50")} />
      </button>
    </TableHead>
  );
}

const StudentRow = memo(function StudentRow({
  student: s,
  selected,
  open,
  canEdit,
  assigneeName,
  assignedToMe,
  onToggle,
  onOpen,
}: {
  student: AlStudent;
  selected: boolean;
  open: boolean;
  canEdit: boolean;
  assigneeName: string | null;
  assignedToMe: boolean;
  onToggle: (id: string, on: boolean) => void;
  onOpen: (id: string) => void;
}) {
  const ranks = [
    s.districtRank !== null ? `DR ${s.districtRank.toLocaleString()}` : "",
    s.islandRank !== null ? `IR ${s.islandRank.toLocaleString()}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <TableRow
      className={cn("h-14 cursor-pointer", open && "bg-muted")}
      data-state={selected ? "selected" : undefined}
      onClick={() => onOpen(s.id)}
    >
      {canEdit && (
        <TableCell onClick={(e) => e.stopPropagation()}>
          <Checkbox aria-label={`Select ${s.fullName}`} checked={selected} onCheckedChange={(v) => onToggle(s.id, Boolean(v))} />
        </TableCell>
      )}
      <TableCell>
        <div className="flex items-center gap-1.5 font-medium">
          <span>{s.fullName}</span>
          {s.mergedCount > 1 && (
            <span className="text-muted-foreground font-mono text-xs" title={`${s.mergedCount} accounts merged`}>
              ×{s.mergedCount}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
          <span className="text-muted-foreground font-mono">{s.nic || s.email || "No NIC"}</span>
          {s.nicStatus === "parent_nic" && <span className="text-amber-700 dark:text-warning">Parent NIC</span>}
          {s.nicStatus === "invalid" && <span className="text-destructive">Bad NIC</span>}
          {s.nicStatus === "missing" && (s.nic || s.email) && <span className="text-destructive">No NIC</span>}
          {s.messagedAt && !isResultRecorded(s) && (
            <span className="text-muted-foreground" title={`Asked on WhatsApp ${new Date(s.messagedAt).toLocaleString()}`}>
              Messaged
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="text-sm">{SHY_META[s.shyBucket].shortLabel}</TableCell>
      <TableCell className="max-w-52 text-sm">
        <div>{s.district || "Not given"}</div>
        <div className="text-muted-foreground truncate text-xs" title={s.school}>
          {s.school || "No school"}
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground font-mono text-xs tabular-nums whitespace-nowrap">
        <span title="Enrollments, live sessions, recordings watched">
          E{s.enrollments} · L{s.liveSessions} · R{s.recordingsWatched}
        </span>
      </TableCell>
      <TableCell className="text-sm">
        {assigneeName ? (
          <span className={cn(assignedToMe && "text-primary font-medium")}>{assigneeName}</span>
        ) : (
          <span className="text-muted-foreground">Not assigned</span>
        )}
      </TableCell>
      <TableCell>
        <StatusDot status={s.checkStatus} />
      </TableCell>
      <TableCell>
        <GradeTile grade={s.ictGrade} label={s.ictGrade ? `ICT ${s.ictGrade}` : "No ICT grade"} />
      </TableCell>
      <TableCell className="text-right font-mono text-sm tabular-nums whitespace-nowrap">
        {s.zScore !== null || ranks || s.resultSummary ? (
          <>
            <div>
              {s.resultSummary && <span className="text-muted-foreground mr-2">{s.resultSummary}</span>}
              {s.zScore !== null ? s.zScore.toFixed(4) : ""}
            </div>
            <div className="text-muted-foreground text-xs">{ranks}</div>
          </>
        ) : (
          <span className="text-muted-foreground">–</span>
        )}
      </TableCell>
    </TableRow>
  );
});

/** The bar that appears above the table when rows are selected. */
export function SelectionBar({
  count,
  team,
  assignee,
  busy,
  onAssigneeChange,
  onApply,
  onClear,
  checkAgainNames = [],
  hiddenTicked = 0,
  checkingAgain = false,
  onCheckAgain,
}: {
  count: number;
  team: AlTeamMember[];
  assignee: string;
  busy: boolean;
  onAssigneeChange: (value: string) => void;
  onApply: () => void;
  onClear: () => void;
  /** The selected students in the current list that have a result to redo. */
  checkAgainNames?: string[];
  hiddenTicked?: number;
  checkingAgain?: boolean;
  onCheckAgain?: () => Promise<boolean>;
}) {
  return (
    <div className="bg-muted flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm">
      <span className="font-medium tabular-nums">
        {count.toLocaleString()} {count === 1 ? "student" : "students"} selected
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={assignee} onValueChange={onAssigneeChange}>
          <SelectTrigger aria-label="Assign to" className="bg-background h-9 w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Not assigned</SelectItem>
            {team.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" size="sm" className="h-9" disabled={busy} onClick={onApply}>
          <UsersIcon />
          Assign
        </Button>
        {onCheckAgain && checkAgainNames.length > 0 && (
          <CheckAgainButton
            names={checkAgainNames}
            hiddenTicked={hiddenTicked}
            busy={checkingAgain}
            onConfirm={onCheckAgain}
          />
        )}
        <Button type="button" size="sm" variant="ghost" className="h-9" onClick={onClear}>
          Clear
        </Button>
      </div>
    </div>
  );
}

export function StudentsTable({
  rows,
  total,
  page,
  totalPages,
  pageSize,
  canEdit,
  selectedIds,
  openStudentId,
  sortField,
  sortDir,
  memberNameById,
  currentUserId,
  onToggle,
  onTogglePage,
  onOpen,
  onSort,
  onPageChange,
  onPageSizeChange,
}: {
  rows: AlStudent[];
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
  canEdit: boolean;
  selectedIds: Set<string>;
  openStudentId: string | null;
  sortField: AlSortField;
  sortDir: 1 | -1;
  memberNameById: Map<string, string>;
  currentUserId: string;
  onToggle: (id: string, on: boolean) => void;
  onTogglePage: (on: boolean) => void;
  onOpen: (id: string) => void;
  onSort: (field: AlSortField) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const allSelected = rows.length > 0 && rows.every((s) => selectedIds.has(s.id));
  const first = page * pageSize + 1;
  const last = Math.min((page + 1) * pageSize, total);

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {canEdit && (
                <TableHead className="w-10">
                  <Checkbox aria-label="Select this page" checked={allSelected} onCheckedChange={(v) => onTogglePage(Boolean(v))} />
                </TableHead>
              )}
              {COLUMNS.map((c) => (
                <SortHeader key={c.label} {...c} sortField={sortField} sortDir={sortDir} onSort={onSort} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={canEdit ? 9 : 8} className="text-muted-foreground py-12 text-center text-sm">
                  No students match these filters
                </TableCell>
              </TableRow>
            ) : (
              rows.map((s) => (
                <StudentRow
                  key={s.id}
                  student={s}
                  selected={selectedIds.has(s.id)}
                  open={openStudentId === s.id}
                  canEdit={canEdit}
                  assigneeName={s.assignedTo ? (memberNameById.get(s.assignedTo) ?? "Member") : null}
                  assignedToMe={s.assignedTo === currentUserId}
                  onToggle={onToggle}
                  onOpen={onOpen}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
        <span className="text-muted-foreground tabular-nums">
          {total > 0 ? `${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()}` : "No students"}
        </span>
        <div className="flex items-center gap-2">
          <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
            <SelectTrigger aria-label="Rows per page" className="h-8 w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="50">50 rows</SelectItem>
              <SelectItem value="100">100 rows</SelectItem>
              <SelectItem value="250">250 rows</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-8"
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="min-w-14 text-center tabular-nums">
            {page + 1} / {totalPages}
          </span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-8"
            aria-label="Next page"
            disabled={page >= totalPages - 1}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
    </Card>
  );
}
