import type { Metadata } from "next";
import { Suspense } from "react";
import { ClassOpsSkeleton } from "@/components/class-ops/class-ops-skeleton";
import { ClassOpsWorkspace, type OpsTab } from "@/components/class-ops/class-ops-workspace";
import { Roster } from "@/components/class-ops/roster";
import { SessionBoard } from "@/components/class-ops/session-board";
import { MonthSelect } from "@/components/month-select";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { requirePage, requireUser } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { getClassOps } from "@/lib/class-ops/queries";
import { isMonthKey, todayISO } from "@/lib/core/month";
import { getLeaveRequests, getOpsOptions, getSessionBoard, getShiftsBetween, type ShiftView } from "@/lib/sessions/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Classes" };

const TABS: OpsTab[] = ["classes", "plan", "sessions", "staff"];

export default async function ClassOpsPage({ searchParams }: PageProps<"/admin/class-ops">) {
  const profile = await requireUser();
  const sp = await searchParams;
  const rawTab = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;

  // Someone with only the Staff roster sees the Staff tab and nothing about classes or fees.
  if (pageAccess(profile, "class_ops") === "none") {
    const { canEdit } = await requirePage("roster");
    return (
      <div className="space-y-4">
        <PageHeader title="Staff roster" description="Duties for classes, invigilation, marking, the office and meetings" />
        {!canEdit && <ReadOnlyNotice />}
        <Suspense fallback={<ClassOpsSkeleton />}>
          <StaffData canEdit={canEdit} me={profile.id} />
        </Suspense>
      </div>
    );
  }

  const { canEdit } = await requirePage("class_ops");
  const raw = Array.isArray(sp.month) ? sp.month[0] : sp.month;
  const month = raw && isMonthKey(raw) ? raw : todayISO().slice(0, 7);
  const tab = TABS.find((t) => t === rawTab) ?? "classes";
  const rosterEdit = canEdit || pageAccess(profile, "roster") === "edit";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Classes"
        description="How many have paid in each class, the tutes each one gets, and who runs each session"
        actions={<MonthSelect value={month} calendar />}
      />
      {!canEdit && <ReadOnlyNotice />}
      <Suspense fallback={<ClassOpsSkeleton />}>
        <ClassOpsData month={month} tab={tab} canEdit={canEdit} rosterEdit={rosterEdit} me={profile.id} />
      </Suspense>
    </div>
  );
}

/** The data part of the page, streamed in after the header. Sessions and staff load only on their tab. */
async function ClassOpsData({
  month,
  tab,
  canEdit,
  rosterEdit,
  me,
}: {
  month: string;
  tab: OpsTab;
  canEdit: boolean;
  rosterEdit: boolean;
  me: string;
}) {
  const supabase = await createClient();
  const data = await getClassOps(supabase, month);
  let view: React.ReactNode = null;
  if (tab === "sessions") {
    const today = todayISO();
    const [{ sessions }, options] = await Promise.all([getSessionBoard(supabase, today), getOpsOptions(supabase)]);
    view = (
      <SessionBoard
        sessions={sessions}
        classes={data.classes.filter((c) => c.is_active).map((c) => ({ id: c.class_id, name: `${c.batch_name} · ${c.name}`, mode: c.mode }))}
        tutes={data.tutes}
        options={options}
        today={today}
        canEdit={canEdit}
      />
    );
  } else if (tab === "staff") {
    view = <StaffData canEdit={rosterEdit} me={me} />;
  }
  return <ClassOpsWorkspace {...data} month={month} tab={tab} canEdit={canEdit} opsView={view} />;
}

async function StaffData({ canEdit, me }: { canEdit: boolean; me: string }) {
  const supabase = await createClient();
  const today = todayISO();
  const [board, options, leave] = await Promise.all([
    getSessionBoard(supabase, today),
    getOpsOptions(supabase),
    getLeaveRequests(supabase, { state: "pending" }),
  ]);
  // Add the duties pending leave touches beyond the next two weeks.
  const extra = await Promise.all(
    leave.map((l) => getShiftsBetween(supabase, l.from, l.to).catch(() => [] as ShiftView[])),
  );
  const byId = new Map([...board.shifts, ...extra.flat()].map((s) => [s.id, s]));
  return (
    <Roster
      shifts={[...byId.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt))}
      sessions={board.sessions}
      leave={leave}
      options={options}
      today={today}
      canEdit={canEdit}
      me={me}
    />
  );
}
