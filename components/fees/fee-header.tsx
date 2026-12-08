"use client";

import Link from "next/link";
import { AlertTriangleIcon, CheckCircle2Icon, MessageCircleIcon, PencilIcon, UsersIcon } from "lucide-react";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { monthLabel } from "@/lib/core/month";
import type { FeeBucket } from "@/lib/fees/buckets";
import type { FeeComparisonSummary } from "@/lib/fees/compare";
import type { FeeClassItem } from "@/lib/fees/queries";

export type FeeNav = { batch?: string; classId?: string | null; prev?: string | null; curr?: string | null };

/** Batch, class and the two months, then the four numbers for the class. */
export function FeeHeader({
  batches,
  classes,
  selectedBatchId,
  selectedClassId,
  prevMonth,
  currMonth,
  summary,
  counts,
  navigate,
}: {
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  selectedBatchId: string;
  selectedClassId: string | null;
  prevMonth: string | null;
  currMonth: string | null;
  summary: FeeComparisonSummary;
  counts: Record<FeeBucket, number>;
  navigate: (params: FeeNav) => void;
}) {
  const batchClasses = classes.filter((c) => c.batchId === selectedBatchId);
  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;
  return (
    <>
      {/* Batch -> Class -> Month selector card */}
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label htmlFor="sel-batch" className="text-muted-foreground text-xs font-medium">
              Batch
            </label>
            <Select
              value={selectedBatchId}
              onValueChange={(bid) => {
                const firstClass = classes.find((c) => c.batchId === bid)?.id ?? null;
                navigate({ batch: bid, classId: firstClass, prev: null, curr: null });
              }}
            >
              <SelectTrigger id="sel-batch">
                <SelectValue placeholder="Choose batch" />
              </SelectTrigger>
              <SelectContent>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="sel-class" className="text-muted-foreground text-xs font-medium">
                Class ({batchClasses.length} in batch)
              </label>
              <Link
                href="/admin/class-ops"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[11px]"
              >
                <PencilIcon className="size-3" /> Classes
              </Link>
            </div>
            <Select
              value={selectedClassId ?? ""}
              disabled={batchClasses.length === 0}
              onValueChange={(cid) => navigate({ classId: cid, prev: null, curr: null })}
            >
              <SelectTrigger id="sel-class">
                <SelectValue placeholder={batchClasses.length === 0 ? "No classes yet" : "Choose class"} />
              </SelectTrigger>
              <SelectContent>
                {batchClasses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} ({c.months.length} mo)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label htmlFor="sel-prev" className="text-muted-foreground text-xs font-medium">
              Previous month (paid baseline)
            </label>
            <Select
              value={prevMonth ?? ""}
              disabled={!selectedClass || selectedClass.months.length === 0}
              onValueChange={(m) => navigate({ prev: m })}
            >
              <SelectTrigger id="sel-prev">
                <SelectValue placeholder="Upload a month first" />
              </SelectTrigger>
              <SelectContent>
                {(selectedClass?.months ?? []).map((m) => (
                  <SelectItem key={m.month} value={m.month} disabled={Boolean(currMonth && m.month >= currMonth)}>
                    {monthLabel(m.month)} ({m.uniqueStudentCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label htmlFor="sel-curr" className="text-muted-foreground text-xs font-medium">
              Current month (checking who paid)
            </label>
            <Select
              value={currMonth ?? ""}
              disabled={!selectedClass || selectedClass.months.length === 0}
              onValueChange={(m) => navigate({ curr: m, prev: prevMonth && prevMonth < m ? prevMonth : null })}
            >
              <SelectTrigger id="sel-curr">
                <SelectValue placeholder="Upload current month" />
              </SelectTrigger>
              <SelectContent>
                {(selectedClass?.months ?? []).map((m) => (
                  <SelectItem key={m.month} value={m.month}>
                    {monthLabel(m.month)} ({m.uniqueStudentCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* KPI Strip */}
      {selectedClass && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={`Paid in ${prevMonth ? monthLabel(prevMonth, "short") : "prev"}`}
            value={summary.prevCount}
            icon={UsersIcon}
            hint={prevMonth ? "Baseline student count" : "Upload previous month"}
          />
          <StatCard
            label={`Paid both (${summary.retentionPct}%)`}
            value={summary.paidBothCount}
            icon={CheckCircle2Icon}
            tone="success"
            hint={
              summary.phoneMatchedCount > 0
                ? `${summary.phoneMatchedCount} matched by phone · +${summary.newCount} new`
                : `+${summary.newCount} new this month`
            }
            delay={0.05}
          />
          <StatCard
            label="Flagged Due"
            value={counts.due_all}
            icon={AlertTriangleIcon}
            tone="warning"
            hint={`${counts.to_message} not messaged yet`}
            delay={0.1}
          />
          <StatCard
            label="WhatsApp Sent"
            value={counts.messaged + counts.promised}
            icon={MessageCircleIcon}
            tone="info"
            hint={
              counts.closed > 0 ? `${counts.closed} excused / left class` : `${counts.to_message} remaining in queue`
            }
            delay={0.15}
          />
        </div>
      )}
    </>
  );
}
