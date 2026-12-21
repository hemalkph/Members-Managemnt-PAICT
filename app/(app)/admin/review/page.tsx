import type { Metadata } from "next";
import Link from "next/link";
import { InboxIcon, LockIcon } from "lucide-react";
import type { ReviewRow } from "@/components/admin/review-sheet";
import { ReviewStatusTabs } from "@/components/admin/review-status-tabs";
import { ReviewTimePopover } from "@/components/admin/review-time-popover";
import { PeriodRuler } from "@/components/fx/period-ruler";
import { ReviewFilters } from "@/components/admin/review-filters";
import { ReviewTable } from "@/components/admin/review-table";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requirePage } from "@/lib/auth";
import { dateToMonthKey, monthKeyToDate, monthLabel, parseMonthParam } from "@/lib/core/month";
import { getPayMonth } from "@/lib/payments";
import { getStructure } from "@/lib/organisation/structure";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/core/validation";
import { matchesSearch } from "@/lib/review/preview";
import { findRepeat } from "@/lib/review/repeats";
import { waitingHours, waitingText } from "@/lib/review/waiting";

export const metadata: Metadata = { title: "Work review" };

const STATUSES = ["pending", "approved", "rejected"] as const;

function param(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  const { canEdit } = await requirePage("review");
  const sp = await searchParams;
  const month = parseMonthParam(sp.month);
  const status = STATUSES.find((s) => s === param(sp.status));
  const member = uuid.safeParse(param(sp.member)).success ? param(sp.member) : null;
  const role = uuid.safeParse(param(sp.role)).success ? param(sp.role) : null;
  const section = uuid.safeParse(param(sp.section)).success ? param(sp.section) : null;
  const q = param(sp.q).slice(0, 100);

  const supabase = await createClient();
  const [structure, { data: members }, payMonth, { data: limitData }, { data: waitingData }] = await Promise.all([
    getStructure(supabase),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    getPayMonth(supabase, month),
    supabase.rpc("review_limit_hours"),
    supabase.rpc("review_waiting_summary"),
  ]);
  // Before migration 082 runs these calls fail: fall back to 24 h and no summary.
  const limitHours = typeof limitData === "number" ? limitData : 24;
  const waiting = waitingData?.[0] ?? null;
  // eslint-disable-next-line react-hooks/purity -- request time, for "Waiting 30 h"
  const nowMs = Date.now();

  let query = supabase
    .from("submissions")
    .select(
      "id, user_id, role_id, title, description, quantity, date_done, links, status, admin_comment, resubmitted_at, reviewed_at, created_at, updated_at, work_month, member:profiles!submissions_user_id_fkey(full_name, email), reviewer:profiles!submissions_reviewed_by_fkey(full_name), roles(name, sections(name)), rate_items(name, unit), exam:exams(name, batch:batches(name)), centre:centres(name), unit_price, amount, task_id, source, submission_attachments(id, file_name, size_bytes), submission_videos(drive_file_id, name, source, folder_name, duration_ms)",
    )
    .eq("work_month", monthKeyToDate(month))
    .order("created_at", { ascending: false });

  if (member) query = query.eq("user_id", member);
  if (role) query = query.eq("role_id", role);
  else if (section) {
    const ids = structure.find((s) => s.id === section)?.roles.map((r) => r.id) ?? [];
    query = query.in("role_id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }

  const { data } = await query;
  const all = data ?? [];
  const monthRows: ReviewRow[] = all.map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description,
    quantity: s.quantity,
    date_done: s.date_done,
    links: s.links,
    status: s.status,
    admin_comment: s.admin_comment,
    resubmittedAt: s.resubmitted_at,
    reviewed_at: s.reviewed_at,
    created_at: s.created_at,
    updatedAt: s.updated_at,
    month: dateToMonthKey(s.work_month),
    userId: s.user_id,
    memberName: s.member?.full_name || s.member?.email || "Unknown",
    memberEmail: s.member?.email ?? "",
    roleName: s.roles?.name ?? "—",
    roleId: s.role_id,
    sectionName: s.roles?.sections?.name ?? "—",
    reviewerName: s.reviewer?.full_name ?? null,
    workType: s.rate_items?.name ?? null,
    examLabel: s.exam ? `${s.exam.batch?.name ? `${s.exam.batch.name} – ` : ""}${s.exam.name}` : null,
    centreName: s.centre?.name ?? null,
    unit: s.rate_items?.unit ?? null,
    unitPrice: s.unit_price === null ? null : Number(s.unit_price),
    amount: s.amount === null ? null : Number(s.amount),
    attachments: s.submission_attachments,
    videos: s.submission_videos,
    fromPaper: Boolean(s.task_id) && /page/i.test(s.rate_items?.unit ?? ""),
    sourceLabel:
      s.source === "paper"
        ? "Ready to log, a finished paper stage"
        : s.source === "task"
          ? "Ready to log, a finished task"
          : null,
  }));
  // The tabs count every status among the search matches; the list shows the chosen one.
  const found = monthRows.filter((r) => matchesSearch(r, q));
  const counts = {
    pending: found.filter((r) => r.status === "pending").length,
    approved: found.filter((r) => r.status === "approved").length,
    rejected: found.filter((r) => r.status === "rejected").length,
  };
  // Repeats are checked across the whole month, so an approved twin still shows on waiting work.
  const rows = found
    .filter((r) => !status || r.status === status)
    .map((r) => {
      const twin = findRepeat(monthRows, r);
      return { ...r, repeat: twin && { id: twin.id, createdAt: twin.created_at } };
    });

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <PageHeader
          title="Work review"
          description="Open a submission to see it, then approve it or send it back"
          actions={
            <>
              <PeriodRuler month={month} className="w-full sm:w-72" />
              {canEdit && <ReviewTimePopover hours={limitHours} />}
            </>
          }
        />
        {waiting && waiting.over_limit > 0 && waiting.oldest_at && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-amber-700 tabular-nums dark:text-amber-300">
              {waiting.over_limit} waiting over {limitHours} h · oldest{" "}
              {waitingText(waitingHours(waiting.oldest_at, nowMs))}
            </span>
            {waiting.oldest_month && (
              <Link
                className="text-muted-foreground hover:text-foreground underline underline-offset-2"
                href={`/admin/review?status=pending&month=${dateToMonthKey(waiting.oldest_month)}`}
              >
                Show the oldest month
              </Link>
            )}
          </p>
        )}
      </div>
      {!canEdit && <ReadOnlyNotice />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ReviewStatusTabs counts={counts} active={status ?? "all"} />
        <ReviewFilters
          month={month}
          sections={structure.map((s) => ({
            id: s.id,
            name: s.name,
            roles: s.roles.map((r) => ({ id: r.id, name: r.name })),
          }))}
          members={(members ?? []).map((m) => ({ id: m.id, name: m.full_name || m.email }))}
        />
      </div>
      {payMonth && (
        <Alert>
          <LockIcon />
          <AlertTitle>{monthLabel(month)} is closed for payments</AlertTitle>
          <AlertDescription>
            Reviews for this month are locked. A main admin can reopen the month from Payments if something needs to
            change.
          </AlertDescription>
        </Alert>
      )}
      {rows.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title={status === "pending" && !q ? "All reviewed" : "Nothing to show"}
          description={
            status === "pending" && !q
              ? `Nothing is waiting for ${monthLabel(month)}`
              : `No submissions match ${q ? `"${q}"` : "these filters"} for ${monthLabel(month)}`
          }
        />
      ) : (
        <ReviewTable rows={rows} readOnly={!canEdit} limitHours={limitHours} nowMs={nowMs} />
      )}
    </div>
  );
}
