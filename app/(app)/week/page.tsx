import type { Metadata } from "next";
import { CalendarCheckIcon } from "lucide-react";
import { WeekViews } from "@/components/agenda/week-views";
import { WEEK_VIEWS, type WeekView } from "@/lib/agenda/build";
import { EmptyState } from "@/components/empty-state";
import BlurText from "@/components/reactbits/blur-text";
import { Sticker } from "@/components/sticker";
import { getMyAgenda } from "@/lib/agenda/queries";
import { requireCompleteProfile } from "@/lib/auth";
import { currentMonthKey, todayISO } from "@/lib/core/month";
import { addDays } from "@/lib/papers";
import { createClient } from "@/lib/supabase/server";
import { DaysOffCard } from "@/components/team/days-off-card";
import { LeaveRequest } from "@/components/team/leave-request";
import { getLeaveRequests, getMyShifts } from "@/lib/sessions/queries";
import { getTeamDirectory } from "@/lib/members/team-directory";
import { awayOn } from "@/lib/team/availability";
import { getTeamDaysOff } from "@/lib/team/days-off-queries";

export const metadata: Metadata = { title: "My week" };

const AHEAD = 120;

/**
 * The member's calendar: paper stages on their work days and tasks on their due
 * day, as an agenda, the next seven days or a month. Overdue work first.
 */
export default async function MyWeekPage({ searchParams }: PageProps<"/week">) {
  const profile = await requireCompleteProfile();
  const asked = (await searchParams).view;
  const view: WeekView = WEEK_VIEWS.find((v) => v === asked) ?? "week";
  const supabase = await createClient();
  const today = todayISO();

  const [agenda, daysOff, team, myShifts, myLeave, names] = await Promise.all([
    getMyAgenda(supabase, profile.id, currentMonthKey()),
    getTeamDaysOff(supabase, today, addDays(today, AHEAD)),
    profile.is_admin ? getTeamDirectory(supabase) : Promise.resolve([]),
    getMyShifts(supabase, profile.id, today, AHEAD),
    getLeaveRequests(supabase, { userId: profile.id }),
    supabase.rpc("active_member_names"),
  ]);
  // The calendar is for dated work: work sent back from review lives on My Day and My work.
  const items = agenda.filter((i) => i.kind !== "returned");
  const away = Array.from({ length: AHEAD }, (_, i) => addDays(today, i)).filter((d) => awayOn(daysOff, profile.id, d));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Sticker name="study" size={64} loop />
        <div className="space-y-1">
          <BlurText as="h1" text="My week" className="text-2xl font-semibold tracking-tight sm:text-3xl" />
          <p className="text-muted-foreground text-sm">
            Your paper stages, tasks and duties by day, week or month. You also get a phone alert the evening before a stage
            starts.
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={CalendarCheckIcon}
          title="Nothing planned for you"
          description="When an admin gives you a paper stage or task, it shows up here on its work days."
        />
      ) : (
        <WeekViews items={items} today={today} away={away} initialView={view} />
      )}
      <DaysOffCard
        daysOff={daysOff}
        me={profile.id}
        isAdmin={profile.is_admin}
        team={team.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name }))}
        today={today}
      />
      <LeaveRequest
        requests={myLeave}
        shifts={myShifts}
        colleagues={(names.data ?? []).filter((n) => n.id !== profile.id)}
        today={today}
      />
    </div>
  );
}
