import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { MarksSkeleton } from "@/components/marks/skeleton";
import { MarksWorkspace } from "@/components/marks/workspace";
import { requirePage } from "@/lib/auth";
import { todayISO } from "@/lib/core/month";
import { deskRights } from "@/lib/marks/access";
import { readExam, readPrefs } from "@/lib/marks/prefs";
import { getDesk, getDeskExams, getExamPapers, getHallPeople, getTeamAndCentres, pickExam } from "@/lib/marks/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Marks desk" };

export default async function MarksPage({ searchParams }: PageProps<"/admin/marks">) {
  const { profile } = await requirePage("marks");
  const { exam } = await searchParams;
  return (
    <Suspense fallback={<MarksSkeleton />}>
      <Desk
        asked={typeof exam === "string" ? exam : null}
        me={{ id: profile.id, ...deskRights(profile) }}
        mainAdmin={profile.is_admin && profile.is_main_admin}
      />
    </Suspense>
  );
}

async function Desk({
  asked,
  me,
  mainAdmin,
}: {
  asked: string | null;
  me: { id: string; operator: boolean; canEnter: boolean };
  mainAdmin: boolean;
}) {
  const [supabase, jar] = await Promise.all([createClient(), cookies()]);
  const today = todayISO();
  const exams = await getDeskExams(supabase, me.operator);
  const exam = pickExam(exams, [asked, readExam(jar)], today);
  const [data, staff, papers, hallPeople] = await Promise.all([
    exam && getDesk(supabase, exam),
    getTeamAndCentres(supabase),
    me.operator ? getExamPapers(supabase, exams.map((e) => e.id)) : {},
    me.operator ? getHallPeople(supabase) : null,
  ]);
  const myHalls = me.operator ? null : (staff.hallsOf.get(me.id) ?? []);
  return (
    <MarksWorkspace
      exams={exams}
      data={data}
      papers={papers}
      team={staff.team}
      centres={staff.centres}
      prefs={readPrefs(jar)}
      me={{ ...me, canEnter: me.canEnter && (!myHalls || myHalls.length > 0), halls: myHalls }}
      today={today}
      mainAdmin={mainAdmin}
      hallPeople={hallPeople}
    />
  );
}
