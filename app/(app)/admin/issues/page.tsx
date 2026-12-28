import type { Metadata } from "next";
import { IssuesWorkspace } from "@/components/issues/issues-workspace";
import { todayISO } from "@/lib/core/month";
import { requireIssues } from "@/lib/issues/access";
import { getIssues, getIssuesSetup } from "@/lib/issues/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Student issues" };

export default async function StudentIssuesPage({ searchParams }: PageProps<"/admin/issues">) {
  const profile = await requireIssues();
  const supabase = await createClient();
  const all = (await searchParams).all === "1";
  const [setup, { issues, older }, candidates] = await Promise.all([
    getIssuesSetup(supabase),
    getIssues(supabase, all),
    profile.is_main_admin ? supabase.rpc("student_issues_candidates") : null,
  ]);
  return (
    <IssuesWorkspace
      me={{ id: profile.id, name: profile.full_name || profile.email }}
      setup={setup}
      issues={issues}
      older={older}
      candidates={candidates?.data ?? []}
      today={todayISO()}
    />
  );
}
