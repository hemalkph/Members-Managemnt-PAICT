import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { MarksSkeleton } from "@/components/marks/skeleton";
import { MarksWorkspace } from "@/components/marks/workspace";
import { requirePage } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { todayISO } from "@/lib/core/month";
import { deskRights } from "@/lib/marks/access";
import { readExam, readPrefs } from "@/lib/marks/prefs";
import { getDesk, getDeskExams, getExamPapers, getTeamAndCentres, pickExam } from "@/lib/marks/queries";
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
        canGiveAccess={pageAccess(profile, "members") === "edit"}
      />
    </Suspense>
  );
}

async function Desk({
  asked,
  me,
  canGiveAccess,
}: {
  asked: string | null;
  me: { id: string; operator: boolean; canEnter: boolean };
  canGiveAccess: boolean;
}) {
  const [supabase, jar] = await Promise.all([createClient(), cookies()]);
  const today = todayISO();
  const exams = await getDeskExams(supabase, me.operator);
  const exam = pickExam(exams, [asked, readExam(jar)], today);
  const [data, staff, papers] = await Promise.all([
    exam && getDesk(supabase, exam),
    getTeamAndCentres(supabase),
    me.operator ? getExamPapers(supabase, exams.map((e) => e.id)) : {},
  ]);
  return (
    <MarksWorkspace
      exams={exams}
      data={data}
      papers={papers}
      {...staff}
      prefs={readPrefs(jar)}
      me={me}
      today={today}
      canGiveAccess={canGiveAccess}
    />
  );
}
