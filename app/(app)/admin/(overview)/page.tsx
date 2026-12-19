import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DailyBriefing } from "@/components/admin/daily-briefing";
import { OperationCard } from "@/components/admin/operations-panel";
import { ReviewDesk } from "@/components/admin/review-desk";
import { CardBoundary } from "@/components/card-error";
import { LinkButton } from "@/components/animate-ui/components/buttons/link-button";
import { reviewQueueHref } from "@/lib/review/navigation";
import { ClipboardCheck } from "@/components/animate-ui/icons/lucide/clipboard-check";
import { LazyTrendChart } from "@/components/charts/lazy";
import { RankedBars } from "@/components/charts/ranked-bars";
import { Desk } from "@/components/fx/desk";
import { PeriodRuler } from "@/components/fx/period-ruler";
import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import { NoticeBoard } from "@/components/notice-board";
import CountUp from "@/components/reactbits/count-up";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePage } from "@/lib/auth";
import { pageAccess, type AccessLevel } from "@/lib/auth/page-access";
import { formatDateTime } from "@/lib/core/format";
import { currentMonthKey, dateToMonthKey, monthKeyToDate, monthLabel, todayISO } from "@/lib/core/month";
import { formatBirthday } from "@/lib/members/birthday";
import { getBirthdays } from "@/lib/members/birthday-queries";
import { getCurrentNotices } from "@/lib/notifications/notices";
import { getStructure } from "@/lib/organisation/structure";
import { getBriefing } from "@/lib/operations/briefing";
import { getOperation } from "@/lib/operations/queries";
import { visibleOperations, type OperationKey } from "@/lib/operations/summary";
import { waitingHours } from "@/lib/review/waiting";
import { createClient } from "@/lib/supabase/server";
import { loggedByDay } from "@/lib/work/daily";
import { sendDueRemindersLater } from "@/lib/work/deadlines";

export const metadata: Metadata = { title: "Admin overview" };

const none = Promise.resolve({ data: null });

export default async function AdminDashboardPage() {
  const { profile } = await requirePage("overview");
  const supabase = await createClient();
  const month = currentMonthKey();
  const today = todayISO();
  const review = pageAccess(profile, "review");
  // Reminders are also sent by a daily job; this catches up when an admin opens the app.
  await sendDueRemindersLater(supabase);

  // Started together, awaited by the part that needs them, so each part streams in on its own.
  const queue = loadReviewQueue(supabase, review);
  // Promise.resolve runs each query once: a Supabase query re-runs every time it is awaited.
  const members = Promise.resolve(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", true));
  const monthRows = Promise.resolve(monthRowsQuery(supabase, month));
  const structure = getStructure(supabase);
  const operations = visibleOperations(profile);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Team overview</h1>
          <PeriodRuler month={month} className="max-w-xl" />
        </div>
        {review !== "none" && (
          <CardBoundary label="the review queue" className="h-10 w-full flex-row items-center px-3 py-0 sm:w-auto">
            <Suspense fallback={<Skeleton className="h-10 w-full rounded-lg sm:w-52" />}>
              <ReviewButton queue={queue} />
            </Suspense>
          </CardBoundary>
        )}
      </div>

      {operations.length > 0 && (
        <CardBoundary label="the briefing" className="min-h-44">
          <Suspense fallback={<Skeleton className="h-44 rounded-xl" />}>
            <BriefingSection supabase={supabase} profile={profile} today={today} />
          </Suspense>
        </CardBoundary>
      )}

      {operations.length > 0 && (
        <section aria-labelledby="attention" className="space-y-2">
          <h2 id="attention" className="text-sm font-medium">
            Needs attention today
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            {operations.map((key) => (
              <li key={key} className="min-w-0">
                {/* Each source loads, fails and refreshes on its own. */}
                <CardBoundary label="this figure" className="h-[124px]">
                  <Suspense fallback={<Skeleton className="h-[124px] rounded-xl" />}>
                    <Operation supabase={supabase} profile={profile} operationKey={key} today={today} />
                  </Suspense>
                </CardBoundary>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CardBoundary label="this month's figures" className="min-h-52">
        <Suspense fallback={<Skeleton className="h-52 rounded-3xl" />}>
          <Band queue={queue} members={members} monthRows={monthRows} review={review} />
        </Suspense>
      </CardBoundary>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <CardBoundary label="the charts" className="min-h-[360px]">
            <Suspense fallback={<ChartsSkeleton />}>
              <Charts monthRows={monthRows} structure={structure} month={month} today={today} />
            </Suspense>
          </CardBoundary>
        </div>

        <div className="min-w-0 space-y-6">
          <CardBoundary label="recent work and notices" className="min-h-96">
            <Suspense fallback={<RailSkeleton />}>
              <Rail today={today} />
            </Suspense>
          </CardBoundary>
        </div>
      </div>
    </div>
  );
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function BriefingSection({
  supabase,
  profile,
  today,
}: {
  supabase: Client;
  profile: Parameters<typeof visibleOperations>[0];
  today: string;
}) {
  return <DailyBriefing initial={await getBriefing(supabase, profile, today)} />;
}

async function Operation({
  supabase,
  profile,
  operationKey,
  today,
}: {
  supabase: Client;
  profile: Parameters<typeof visibleOperations>[0];
  operationKey: OperationKey;
  today: string;
}) {
  const group = await getOperation(supabase, profile, operationKey, today);
  return group && <OperationCard initial={group} />;
}
type ReviewQueue = Awaited<ReturnType<typeof loadReviewQueue>>;
type MonthRows = Promise<Awaited<ReturnType<typeof monthRowsQuery>>>;

function monthRowsQuery(supabase: Client, month: string) {
  return supabase.from("submissions").select("status, role_id, created_at").eq("work_month", monthKeyToDate(month));
}

/** What is waiting for review: shared by the header button and the band. */
async function loadReviewQueue(supabase: Client, review: AccessLevel) {
  const [pendingRows, { data: limitData }, { data: waitingData }] = await Promise.all([
    supabase.from("submissions").select("amount").eq("status", "pending"),
    review !== "none" ? supabase.rpc("review_limit_hours") : none,
    review !== "none" ? supabase.rpc("review_waiting_summary") : none,
  ]);
  const pending = pendingRows.data ?? [];
  return {
    waiting: pending.length,
    value: pending.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    limitHours: typeof limitData === "number" ? limitData : 24,
    summary: Array.isArray(waitingData) ? waitingData[0] : null,
  };
}

async function ReviewButton({ queue }: { queue: Promise<ReviewQueue> }) {
  const { waiting, summary } = await queue;
  return waiting > 0 ? (
    <LinkButton href={reviewQueueHref(summary?.oldest_month ?? null)} size="lg" hoverScale={1} className="w-full sm:w-auto">
      <ClipboardCheck /> Start reviewing ({waiting.toLocaleString()})
    </LinkButton>
  ) : (
    <LinkButton href="/admin/review" size="lg" variant="outline" hoverScale={1} className="w-full sm:w-auto">
      <ClipboardCheck /> Open work review
    </LinkButton>
  );
}

async function Band({
  queue,
  members,
  monthRows,
  review,
}: {
  queue: Promise<ReviewQueue>;
  members: Promise<{ count: number | null }>;
  monthRows: MonthRows;
  review: AccessLevel;
}) {
  const [{ waiting, value, limitHours, summary }, { count: memberCount }, { data }] = await Promise.all([
    queue,
    members,
    monthRows,
  ]);
  const rows = data ?? [];
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  // eslint-disable-next-line react-hooks/purity -- request time, for "Oldest waiting 30 h"
  const nowMs = Date.now();
  const figures = [
    { label: "Active members", value: memberCount ?? 0 },
    { label: "Logged", value: rows.length },
    { label: "Approved", value: count("approved") },
    { label: "Sent back", value: count("rejected") },
  ];

  return (
      <Desk sheets="none" className="px-6 py-6 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-end">
          {review !== "none" && (
            <ReviewDesk
              waiting={waiting}
              oldestHours={summary?.oldest_at ? waitingHours(summary.oldest_at, nowMs) : null}
              overLimit={summary?.over_limit ?? 0}
              limitHours={limitHours}
              value={value}
              canEdit={review === "edit"}
            />
          )}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:col-start-2">
            {figures.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="truncate text-xs text-white/70">{f.label}</dt>
                <dd className="mt-1 font-mono text-2xl font-medium tabular-nums">
                  <CountUp to={f.value} duration={0.6} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Desk>
  );
}

async function Charts({
  monthRows,
  structure: structurePromise,
  month,
  today,
}: {
  monthRows: MonthRows;
  structure: ReturnType<typeof getStructure>;
  month: string;
  today: string;
}) {
  const [{ data }, structure] = await Promise.all([monthRows, structurePromise]);
  const rows = data ?? [];
  const days = loggedByDay(rows, month, today);
  const lastWeek = days.slice(-7).reduce((sum, d) => sum + d.count, 0);

  const sectionOfRole = new Map(structure.flatMap((s) => s.roles.map((r) => [r.id, s.id] as const)));
  const bySection = new Map(structure.map((s) => [s.id, { name: s.name, approved: 0, pending: 0, rejected: 0 }]));
  for (const row of rows) {
    const datum = bySection.get(sectionOfRole.get(row.role_id) ?? "");
    if (datum) datum[row.status] += 1;
  }
  const sectionRows = [...bySection.entries()]
    .filter(([, d]) => d.approved + d.pending > 0)
    .map(([id, d]) => ({
      key: id,
      label: d.name,
      value: d.approved + d.pending,
      accent: d.approved,
      figure: d.approved.toLocaleString(),
      sub: `${d.approved} approved · ${d.pending} waiting${d.rejected ? ` · ${d.rejected} sent back` : ""}`,
    }));

  return (
    <>
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="text-base font-medium">Work logged this pay month</CardTitle>
          <CardDescription className="tabular-nums">
            {rows.length.toLocaleString()} {rows.length === 1 ? "submission" : "submissions"}
            {lastWeek > 0 && ` · ${lastWeek} in the last 7 days`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LazyTrendChart
            days={days}
            dayLabel="logged that day"
            totalLabel="logged so far"
            empty={`Nothing logged for ${monthLabel(month)} yet`}
          />
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="text-base font-medium">By section</CardTitle>
          <CardDescription>Blue is approved, grey is waiting</CardDescription>
        </CardHeader>
        <CardContent>
          <RankedBars
            rows={sectionRows}
            head={["Section", "Approved"]}
            empty={structure.length === 0 ? "Add sections and roles to see this list" : "No work logged this month yet"}
          />
        </CardContent>
      </Card>
    </>
  );
}

function ChartsSkeleton() {
  return (
    <>
      <Skeleton className="h-[360px] rounded-xl" />
      <Skeleton className="h-56 rounded-xl" />
    </>
  );
}

/** Recent work, notices and birthdays stream in after the band and the chart. */
async function Rail({ today }: { today: string }) {
  const supabase = await createClient();
  const [recent, notices, birthdays] = await Promise.all([
    supabase
      .from("submissions")
      .select("id, title, status, created_at, work_month, member:profiles!submissions_user_id_fkey(full_name, email), roles(name)")
      .order("created_at", { ascending: false })
      .limit(8),
    getCurrentNotices(supabase, 3),
    getBirthdays(supabase, today, 30),
  ]);
  const recentRows = recent.data ?? [];

  return (
    <>
      <Card className="gap-3">
        <CardHeader className="flex flex-row items-baseline justify-between gap-3">
          <CardTitle className="text-base font-medium">Recent submissions</CardTitle>
          <Link href="/admin/review" className="text-muted-foreground hover:text-foreground text-xs">
            Open work review
          </Link>
        </CardHeader>
        <CardContent className="px-2">
          {recentRows.length === 0 ? (
            <p className="text-muted-foreground px-4 py-6 text-sm">No submissions yet</p>
          ) : (
            <ul>
              {recentRows.map((s) => {
                const status = SUBMISSION_STATUS[s.status as keyof typeof SUBMISSION_STATUS];
                return (
                  <li key={s.id}>
                    <Link
                      href={`/admin/review?month=${dateToMonthKey(s.work_month)}&status=${s.status}`}
                      className="hover:bg-muted/60 block space-y-0.5 rounded-lg px-4 py-2.5 transition-colors"
                    >
                      <span className="block truncate text-sm">{s.title}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {s.member?.full_name || s.member?.email}
                        {s.roles?.name && ` · ${s.roles.name}`}
                      </span>
                      <span className="text-muted-foreground flex items-center gap-2 text-xs">
                        {status && <StatusDot tone={status.tone} label={status.label} className="text-foreground text-xs" />}
                        <span className="tabular-nums">{formatDateTime(s.created_at)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <NoticeBoard notices={notices} manageHref="/admin/notices" />

      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base font-medium">Upcoming birthdays</CardTitle>
          <CardDescription>Next 30 days, from members&apos; NIC numbers</CardDescription>
        </CardHeader>
        <CardContent className="px-2">
          {birthdays.length === 0 ? (
            <p className="text-muted-foreground px-4 text-sm">No birthdays in the next 30 days</p>
          ) : (
            <ul>
              {birthdays.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/admin/members/${b.id}`}
                    className="hover:bg-muted/60 flex items-center gap-3 rounded-lg px-4 py-2.5 transition-colors"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{b.name}</span>
                      <span className="text-muted-foreground block text-xs">
                        {formatBirthday(b.dateOfBirth)} · turns {b.turning}
                      </span>
                    </span>
                    {b.daysUntil === 0 ? (
                      <StatusDot tone="info" label="Today" className="text-xs" />
                    ) : (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {b.daysUntil === 1 ? "Tomorrow" : `In ${b.daysUntil} days`}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function RailSkeleton() {
  return (
    <>
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </>
  );
}
