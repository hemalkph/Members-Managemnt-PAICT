import type { Metadata } from "next";
import { Suspense } from "react";
import { ClassOpsSkeleton } from "@/components/class-ops/class-ops-skeleton";
import { ClassOpsWorkspace, type OpsTab } from "@/components/class-ops/class-ops-workspace";
import { EquipmentRegister } from "@/components/class-ops/equipment-register";
import { Roster } from "@/components/class-ops/roster";
import { SessionBoard } from "@/components/class-ops/session-board";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { MonthSelect } from "@/components/month-select";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { requirePage, requireUser } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { getClassOps } from "@/lib/class-ops/queries";
import { isMonthKey, todayISO } from "@/lib/core/month";
import { getEquipmentRegister } from "@/lib/equipment/custody";
import {
  getLeaveRequests,
  getOpsOptions,
  getSessionBoard,
  getShiftsBetween,
  type ShiftView,
} from "@/lib/sessions/queries";
import { createClient } from "@/lib/supabase/server";
import { sendDueRemindersLater } from "@/lib/work/deadlines";

export const metadata: Metadata = { title: "Classes" };

const TABS: OpsTab[] = ["classes", "plan", "sessions", "staff", "equipment"];

export default async function ClassOpsPage({ searchParams }: PageProps<"/admin/class-ops">) {
  const profile = await requireUser();
  const sp = await searchParams;
  const rawTab = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;

  // Someone with only the Staff roster or Equipment sees those, and nothing about classes or fees.
  if (pageAccess(profile, "class_ops") === "none") {
    const roster = pageAccess(profile, "roster") !== "none";
    const equipment = pageAccess(profile, "equipment") !== "none";
    if (equipment && (!roster || rawTab === "equipment")) {
      const { canEdit } = await requirePage("equipment");
      return (
        <div className="space-y-4">
          <PageHeader title="Equipment" description="Tagged items, who has them and what happened to them" />
          {roster && <SlidingTabs aria-label="View" value="equipment" tabs={ONLY_TABS} />}
          {!canEdit && <ReadOnlyNotice />}
          <Suspense fallback={<ClassOpsSkeleton />}>
            <EquipmentData canEdit={canEdit} />
          </Suspense>
        </div>
      );
    }
    const { canEdit } = await requirePage("roster");
    return (
      <div className="space-y-4">
        <PageHeader
          title="Staff roster"
          description="Duties for classes, invigilation, marking, the office and meetings"
        />
        {equipment && <SlidingTabs aria-label="View" value="staff" tabs={ONLY_TABS} />}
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
  const equipmentAccess = pageAccess(profile, "equipment");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Classes"
        description="How many have paid in each class, the tutes each one gets, and who runs each session"
        actions={<MonthSelect value={month} calendar />}
      />
      {!canEdit && <ReadOnlyNotice />}
      <Suspense fallback={<ClassOpsSkeleton />}>
        <ClassOpsData
          month={month}
          tab={tab === "equipment" && equipmentAccess === "none" ? "classes" : tab}
          canEdit={canEdit}
          rosterEdit={rosterEdit}
          equipmentEdit={equipmentAccess === "edit" ? true : equipmentAccess === "view" ? false : null}
          me={profile.id}
        />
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
  equipmentEdit,
  me,
}: {
  month: string;
  tab: OpsTab;
  canEdit: boolean;
  rosterEdit: boolean;
  /** Null: no equipment access, so no Equipment tab. */
  equipmentEdit: boolean | null;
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
        classes={data.classes
          .filter((c) => c.is_active)
          .map((c) => ({ id: c.class_id, name: `${c.batch_name} · ${c.name}`, mode: c.mode }))}
        tutes={data.tutes}
        options={options}
        today={today}
        canEdit={canEdit}
      />
    );
  } else if (tab === "staff") {
    view = <StaffData canEdit={rosterEdit} me={me} />;
  } else if (tab === "equipment" && equipmentEdit !== null) {
    view = <EquipmentData canEdit={equipmentEdit} />;
  }
  return (
    <ClassOpsWorkspace
      {...data}
      month={month}
      tab={tab}
      canEdit={canEdit}
      opsView={view}
      showEquipment={equipmentEdit !== null}
    />
  );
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

const ONLY_TABS = [
  { key: "staff", label: "Staff", href: "/admin/class-ops?tab=staff" },
  { key: "equipment", label: "Equipment", href: "/admin/class-ops?tab=equipment" },
];

async function EquipmentData({ canEdit }: { canEdit: boolean }) {
  const supabase = await createClient();
  const [assets, { data: members }] = await Promise.all([
    getEquipmentRegister(supabase),
    supabase.rpc("active_member_names"),
    sendDueRemindersLater(supabase, "remind_equipment_returns"),
  ]);
  return <EquipmentRegister assets={assets} members={members ?? []} canEdit={canEdit} />;
}
