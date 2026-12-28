import "server-only";

import { redirect } from "next/navigation";
import { getActionContext, getAuthSession, requireUser } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { onIssueTeam } from "@/lib/issues/team-check";
import { isProfileComplete } from "@/lib/members/profile-completion";
import type { Profile } from "@/lib/supabase/database.types";

const allowed = async (profile: Profile) => pageAccess(profile, "student_issues") !== "none" || (await onIssueTeam(profile));

/** For the page: main admins and the people on its list, with the two-step code (the database checks the same). */
export async function requireIssues(): Promise<Profile> {
  const profile = await requireUser();
  if (!(await allowed(profile))) redirect(pageAccess(profile, "overview") !== "none" ? "/admin" : "/dashboard");
  if (!profile.is_admin && !isProfileComplete(profile)) redirect("/profile?complete=1");
  if (!(await getAuthSession())?.twoStepVerified) redirect("/security?required=1");
  return profile;
}

/** For its Server Actions and Route Handlers. */
export async function issuesContext() {
  const ctx = await getActionContext();
  if (!ctx || !(await allowed(ctx.profile)) || !(await getAuthSession())?.twoStepVerified) return null;
  return ctx;
}
