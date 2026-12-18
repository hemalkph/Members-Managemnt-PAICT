import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CardBoundary } from "@/components/card-error";
import { LinkButton } from "@/components/animate-ui/components/buttons/link-button";
import { NotebookPen } from "@/components/animate-ui/icons/lucide/notebook-pen";
import { Desk } from "@/components/fx/desk";
import { PeriodRuler } from "@/components/fx/period-ruler";
import { MyDay } from "@/components/agenda/my-day";
import { EarningsBreakdown } from "@/components/member/earnings-breakdown";
import { sortDue, taskHref } from "@/components/member/due-next";
import { MonthList } from "@/components/member/month-list";
import { PayPhone } from "@/components/member/pay-phone";
import { RolesList } from "@/components/member/roles-list";
import { NoticeBoard } from "@/components/notice-board";
import { GettingStarted } from "@/components/onboarding/getting-started";
import { WelcomeGuide } from "@/components/onboarding/welcome-guide";
import CountUp from "@/components/reactbits/count-up";
import { TuteTodayCard } from "@/components/tutes/tute-today-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardGridSkeleton, MyDaySkeleton } from "./loading";
import { getMyCoverAsks } from "@/lib/sessions/queries";
import { getMyAgenda, getMyIssues } from "@/lib/agenda/queries";
import { requireCompleteProfile } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { MEMBERS_CAN_SEE_PAYSLIPS, SHOW_MEMBERS_THEIR_EARNINGS } from "@/lib/core/config";
import { formatDay } from "@/lib/core/format";
import { currentMonthKey, monthLabel, periodProgress, shiftMonth, todayISO } from "@/lib/core/month";
import { signedAvatarUrl } from "@/lib/core/storage";
import { getMyPayMonth, getMySalary, getSubmissionsForMonth, summarise } from "@/lib/members/queries";
import { getCurrentNotices } from "@/lib/notifications/notices";
import { getMemberRoles, type RoleWithSection } from "@/lib/organisation/structure";
import { getClosedMonthKeys, getLastPayslip } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { getTasks } from "@/lib/tasks/queries";
import { pickDeadline } from "@/lib/work/deadline-pick";
import { bandCopy } from "@/lib/work/band";
import { getDeadlines, sendDueRemindersLater } from "@/lib/work/deadlines";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

type Profile = Awaited<ReturnType<typeof requireCompleteProfile>>;

export default async function DashboardPage() {
  const profile = await requireCompleteProfile();
  const supabase = await createClient();
  // Reminders: also sent by a daily job; this catches up after the page is sent.
  await sendDueRemindersLater(supabase);
  // Only the title row waits: the member's work month (this month, or a later pay start) and roles.
  const [month, roles] = await Promise.all([getMyPayMonth(supabase, profile.id), getMemberRoles(supabase, profile.id)]);
  const canLog = roles.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Your work</h1>
          <PeriodRuler month={month} className="max-w-xl" />
        </div>
        {canLog && (
          <LinkButton href="/work/new" size="lg" hoverScale={1} className="w-full sm:w-auto">
            <NotebookPen /> Submit work
          </LinkButton>
        )}
      </div>

      <WelcomeGuide userId={profile.id} firstName={(profile.full_name || "there").split(" ")[0]} />

      <CardBoundary label="your day" className="min-h-32">
        <Suspense fallback={<MyDaySkeleton />}>
          <MyDaySection userId={profile.id} month={month} />
        </Suspense>
      </CardBoundary>

      {/* The band, phone and lists stream in behind the title row. */}
      <CardBoundary label="your work" className="min-h-48">
        <Suspense fallback={<DashboardGridSkeleton />}>
          <DashboardGrid profile={profile} month={month} roles={roles} />
        </Suspense>
      </CardBoundary>
    </div>
  );
}

async function DashboardGrid({ profile, month, roles }: { profile: Profile; month: string; roles: RoleWithSection[] }) {
  const supabase = await createClient();
  const now = currentMonthKey();
  const previous = shiftMonth(now, -1);
  const [
    submissions,
    { data: bank },
    salary,
    deadlines,
    closedMonths,
    myTasks,
    avatarUrl,
    { count: alertDevices },
    lastPayslip,
  ] = await Promise.all([
    getSubmissionsForMonth(supabase, profile.id, month),
    supabase.from("bank_details").select("user_id").eq("user_id", profile.id).maybeSingle(),
    SHOW_MEMBERS_THEIR_EARNINGS ? getMySalary(supabase, profile.id, month) : Promise.resolve(0),
    getDeadlines(supabase, [...new Set([previous, now, month])]),
    getClosedMonthKeys(supabase),
    getTasks(supabase, { assigneeId: profile.id, statuses: ["open"], limit: 20 }),
    SHOW_MEMBERS_THEIR_EARNINGS ? signedAvatarUrl(supabase, profile.avatar_path) : Promise.resolve(null),
    supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
    SHOW_MEMBERS_THEIR_EARNINGS && MEMBERS_CAN_SEE_PAYSLIPS ? getLastPayslip(supabase, profile.id) : Promise.resolve(null),
  ]);
  const setupSteps = [
    {
      key: "photo",
      label: "Add a profile picture",
      hint: "So the team knows who's who",
      href: "/profile",
      done: Boolean(profile.avatar_path),
    },
    {
      key: "whatsapp",
      label: "Add your WhatsApp number",
      hint: "Needed for paper reviews",
      href: "/profile",
      done: Boolean(profile.whatsapp),
    },
    { key: "bank", label: "Add your bank details", hint: "So you can be paid", href: "/bank", done: Boolean(bank) },
    {
      key: "alerts",
      label: "Turn on phone alerts",
      hint: "Get “Your turn” on your phone",
      href: "/notifications",
      done: (alertDevices ?? 0) > 0,
    },
  ];
  const deadline = pickDeadline({ month, now, deadlines, closedMonths });
  const openDeadline =
    roles.length > 0 && deadline?.lastDayLabel && !deadline.passed && deadline.daysLeft !== null ? deadline : null;
  const summary = summarise(submissions);
  const showPhone = SHOW_MEMBERS_THEIR_EARNINGS;

  // Pay phone: fixed salary grows day by day through the pay period (11th → 10th).
  const { day, days: daysInMonth } = periodProgress(month);
  const salaryEarned = Math.round(((salary * day) / daysInMonth) * 100) / 100;
  const dueTasks = sortDue(myTasks);
  const approvedWork = submissions.filter((s) => s.status === "approved");

  const band = bandCopy({
    hasRoles: roles.length > 0,
    monthName: monthLabel(month),
    deadline: openDeadline
      ? { monthName: monthLabel(openDeadline.month), lastDay: openDeadline.lastDayLabel!, daysLeft: openDeadline.daysLeft! }
      : null,
  });
  const figures = [
    { label: "Logged", value: summary.total },
    { label: "Waiting for review", value: summary.pending },
    {
      label: "Sent back",
      value: summary.rejected,
      href: summary.rejected > 0 ? `/work?status=rejected&month=${month}` : undefined,
    },
  ];

  return (
    <>
      {/* Wide screens: the band runs across, the phone stands on it in the right column and the rail follows it. */}
      <div className={cn("grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]", showPhone && "lg:grid-rows-[auto_auto_1fr]")}>
        <Desk className={cn("px-6 py-6 sm:px-8 lg:col-span-2 lg:col-start-1 lg:row-start-1", showPhone && "lg:pr-[348px]")}>
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-lg font-medium">{band.title}</p>
                <p className="text-sm text-white/70">{band.note}</p>
              </div>
              {band.canLog && (
                <Link
                  href="/work/new"
                  className="inline-flex h-9 shrink-0 items-center self-start sm:self-auto justify-center rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                >
                  Log work
                </Link>
              )}
            </div>
            {(band.canLog || summary.total > 0) && (
              <dl className="grid grid-cols-3 gap-4 border-t border-white/15 pt-4">
                {figures.map((f) => (
                  <div key={f.label} className="min-w-0">
                    <dt className="truncate text-xs text-white/70">{f.label}</dt>
                    <dd className="mt-1 font-mono text-2xl font-medium tabular-nums">
                      {f.href ? (
                        <Link
                          href={f.href}
                          className="underline decoration-white/40 underline-offset-4 hover:decoration-white"
                          aria-label={`${f.value} sent back, show them`}
                        >
                          <CountUp to={f.value} duration={0.6} />
                        </Link>
                      ) : (
                        <CountUp to={f.value} duration={0.6} />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </Desk>

        {showPhone && (
          <div className="relative z-10 mx-auto w-full max-w-[300px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-12">
            <PayPhone
              userId={profile.id}
              name={profile.full_name || profile.email}
              avatarUrl={avatarUrl}
              month={month}
              monthName={monthLabel(month)}
              day={day}
              daysInMonth={daysInMonth}
              salary={salary}
              salaryEarned={salaryEarned}
              workApproved={summary.earnedApproved}
              workPending={summary.earnedPending}
              doneCount={summary.approved}
              dueCount={dueTasks.length}
              overdueCount={dueTasks.filter((t) => t.overdue).length}
              due={dueTasks.slice(0, 2).map((t) => ({
                id: t.id,
                title: t.title,
                dueLabel: t.dueLabel,
                overdue: t.overdue,
                high: t.priority === "high",
                href: taskHref(t),
              }))}
              done={approvedWork
                .slice(0, 2)
                .map((s) => ({ id: s.id, title: s.title, amount: Number(s.amount ?? 0) || 0 }))}
              hasBank={Boolean(bank)}
            />
          </div>
        )}

        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-span-2 lg:row-start-2">
          <GettingStarted userId={profile.id} steps={setupSteps} />
          <MonthList submissions={submissions} month={month} showMoney={SHOW_MEMBERS_THEIR_EARNINGS} />
        </div>

        <div className={cn("min-w-0 space-y-6 lg:col-start-2", showPhone ? "lg:row-start-3" : "lg:row-start-2")}>
          {showPhone && salary + summary.earnedApproved + summary.earnedPending > 0 && (
            <CardBoundary label="your pay estimate" className="min-h-40">
              <EarningsBreakdown
                monthName={monthLabel(month)}
                salary={salary}
                approved={summary.earnedApproved}
                pending={summary.earnedPending}
                day={day}
                days={daysInMonth}
                payslip={lastPayslip && { id: lastPayslip.id, monthName: monthLabel(lastPayslip.month) }}
              />
            </CardBoundary>
          )}
          <CardBoundary label="notices and roles" className="min-h-44">
            <Suspense fallback={<RailSkeleton />}>
              <Rail profile={profile} roles={roles} />
            </Suspense>
          </CardBoundary>
        </div>
      </div>
    </>
  );
}

/** My Day: overdue, today, sent back and undated work, from the same records as My week. */
async function MyDaySection({ userId, month }: { userId: string; month: string }) {
  const supabase = await createClient();
  const today = todayISO();
  const [items, issues, coverAsks] = await Promise.all([
    getMyAgenda(supabase, userId, month),
    getMyIssues(supabase, userId),
    getMyCoverAsks(supabase),
  ]);
  return <MyDay items={items} issues={issues} coverAsks={coverAsks} today={today} dateLabel={formatDay(today)} />;
}

/** Notices, today's tutes and roles: they stream in after the band and the phone. */
async function Rail({ profile, roles }: { profile: Profile; roles: RoleWithSection[] }) {
  const supabase = await createClient();
  const [notices, { data: tuteCounts }] = await Promise.all([
    getCurrentNotices(supabase, 5),
    pageAccess(profile, "tutes") !== "none" ? supabase.rpc("tute_today") : Promise.resolve({ data: null }),
  ]);
  return (
    <>
      {notices.length > 0 && <NoticeBoard notices={notices} />}
      <TuteTodayCard counts={tuteCounts} />
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base font-medium">My roles</CardTitle>
          <CardDescription>You can log work for these roles</CardDescription>
        </CardHeader>
        <CardContent>
          <RolesList roles={roles} emptyText="No roles yet. Ask an admin to assign your roles." />
        </CardContent>
      </Card>
    </>
  );
}

function RailSkeleton() {
  return (
    <>
      <Skeleton className="h-44 rounded-xl" />
      <Skeleton className="h-32 rounded-xl" />
    </>
  );
}
