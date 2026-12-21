import "server-only";

import { redirect } from "next/navigation";
import { getActionContext, getAuthSession, requireUser } from "@/lib/auth";
import { pageAccess, pageNeedsTwoStep } from "@/lib/auth/page-access";
import { isAlHelper } from "@/lib/al-results/helper-check";
import { alRoleFor, type AlRole } from "@/lib/al-results/role";
import { isProfileComplete } from "@/lib/members/profile-completion";
import type { Profile } from "@/lib/supabase/database.types";

/** For the A/L Results page: managers, viewers and helpers get in, everyone else goes home. */
export async function requireAlResults(): Promise<{ profile: Profile; role: AlRole }> {
  const profile = await requireUser();
  const level = pageAccess(profile, "al_results");
  const role = alRoleFor(level, level === "none" && (await isAlHelper(profile)));
  if (!role) redirect(pageAccess(profile, "overview") !== "none" ? "/admin" : "/dashboard");
  if (!profile.is_admin && !isProfileComplete(profile)) redirect("/profile?complete=1");
  // Helpers are always members, so like members on A/L Results they need the code only
  // when they turned two-step on (requireUser already sends those to the code page).
  if (role !== "helper" && pageNeedsTwoStep(profile, "al_results") && !(await getAuthSession())?.twoStepVerified) {
    redirect("/security?required=1");
  }
  return { profile, role };
}

/** For A/L Results Server Actions: re-checks everything and says who the person is. */
export async function alActionContext() {
  const ctx = await getActionContext();
  if (!ctx) return null;
  const level = pageAccess(ctx.profile, "al_results");
  const role = alRoleFor(level, level === "none" && (await isAlHelper(ctx.profile)));
  if (!role) return null;
  if (role !== "helper" && pageNeedsTwoStep(ctx.profile, "al_results") && !(await getAuthSession())?.twoStepVerified) {
    return null;
  }
  return { ...ctx, role };
}
