import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2Icon, InboxIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { EarningsBreakdown } from "@/components/member/earnings-breakdown";
import { MonthlySummary } from "@/components/member/monthly-summary";
import { PaperDraftsCard } from "@/components/member/paper-drafts-card";
import { SubmissionCard } from "@/components/member/submission-card";
import { MonthSelect } from "@/components/month-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireCompleteProfile } from "@/lib/auth";
import { MEMBERS_CAN_SEE_PAYSLIPS, SHOW_MEMBERS_THEIR_EARNINGS } from "@/lib/core/config";
import { getMySalary, getSubmissionsForMonth, summarise } from "@/lib/members/queries";
import { monthLabel, parseMonthParam, periodProgress } from "@/lib/core/month";
import { getLastPayslip } from "@/lib/payments";
import { parseWorkStatus } from "@/lib/review/navigation";
import { getPaperDrafts, toDraftItems } from "@/lib/papers/drafts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My work" };

export default async function MyWorkPage({ searchParams }: PageProps<"/work">) {
  const profile = await requireCompleteProfile();
  const sp = await searchParams;
  const month = parseMonthParam(sp.month);
  const onlySentBack = parseWorkStatus(sp.status) === "rejected";
  const supabase = await createClient();
  const [submissions, salary, drafts, { data: limitData }, lastPayslip] = await Promise.all([
    getSubmissionsForMonth(supabase, profile.id, month),
    SHOW_MEMBERS_THEIR_EARNINGS ? getMySalary(supabase, profile.id, month) : Promise.resolve(0),
    getPaperDrafts(supabase, profile.id),
    supabase.rpc("review_limit_hours"),
    SHOW_MEMBERS_THEIR_EARNINGS && MEMBERS_CAN_SEE_PAYSLIPS ? getLastPayslip(supabase, profile.id) : Promise.resolve(null),
  ]);
  // Falls back to 24 h until migration 082 runs.
  // eslint-disable-next-line react-hooks/purity -- request time, for "Waiting 30 h"
  const nowMs = Date.now();
  const review = { limitHours: typeof limitData === "number" ? limitData : 24, nowMs };
  const summary = summarise(submissions);
  const shown = onlySentBack ? submissions.filter((s) => s.status === "rejected") : submissions;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My work"
        description="Your submissions and their review status."
        actions={
          <>
            <MonthSelect value={month} />
            <Button asChild>
              <Link href={`/work/new?month=${month}`}>
                <FilePlus2Icon /> Submit work
              </Link>
            </Button>
          </>
        }
      />
      <PaperDraftsCard drafts={toDraftItems(drafts)} showMoney={SHOW_MEMBERS_THEIR_EARNINGS} />
      {/* The pay estimate explains the money, so the summary keeps to counts. */}
      <MonthlySummary month={month} {...summary} salary={salary} showMoney={false} />
      {SHOW_MEMBERS_THEIR_EARNINGS && (summary.earnedApproved > 0 || summary.earnedPending > 0 || salary > 0) && (
        <EarningsBreakdown
          monthName={monthLabel(month)}
          salary={salary}
          approved={summary.earnedApproved}
          pending={summary.earnedPending}
          {...periodProgress(month)}
          payslip={lastPayslip && { id: lastPayslip.id, monthName: monthLabel(lastPayslip.month) }}
        />
      )}
      {onlySentBack && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-medium">Sent back</h2>
          <Link
            href={`/work?month=${month}`}
            className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-2"
          >
            Show all
          </Link>
        </div>
      )}
      {onlySentBack && shown.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title="Nothing is sent back"
          description={`All your work for ${monthLabel(month)} is approved or waiting.`}
        />
      ) : submissions.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title={`No work logged for ${monthLabel(month)}`}
          description="When you finish a task, add it here so an admin can review it."
          action={
            <Button asChild variant="outline">
              <Link href={`/work/new?month=${month}`}>
                <FilePlus2Icon /> Submit work
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((s) => (
            <SubmissionCard key={s.id} submission={s} showMoney={SHOW_MEMBERS_THEIR_EARNINGS} review={review} />
          ))}
        </div>
      )}
    </div>
  );
}
