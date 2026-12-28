import type { Metadata } from "next";
import { IssuesWorkspace } from "@/components/issues/issues-workspace";
import { todayISO } from "@/lib/core/month";
import { requireIssues } from "@/lib/issues/access";
import { getIssuesSetup, getOpenIssues } from "@/lib/issues/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Student issues" };

export default async function StudentIssuesPage() {
  const profile = await requireIssues();
  const supabase = await createClient();
  const [setup, issues, candidates] = await Promise.all([
    getIssuesSetup(supabase),
    getOpenIssues(supabase),
    profile.is_main_admin ? supabase.rpc("student_issues_candidates") : null,
  ]);
  return (
    <IssuesWorkspace
      me={{ id: profile.id, name: profile.full_name || profile.email }}
      setup={setup}
      issues={issues}
      candidates={candidates?.data ?? []}
      today={todayISO()}
    />
  );
}
