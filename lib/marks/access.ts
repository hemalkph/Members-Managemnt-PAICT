import "server-only";
import { getActionContext } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";

type Profile = Parameters<typeof pageAccess>[0];

/** An Operator can edit Student details. They open exams, share papers and can enter any mark. */
export function deskRights(profile: Profile) {
  const operator = pageAccess(profile, "student_details") === "edit";
  return { operator, canEnter: operator || pageAccess(profile, "marks") === "edit" };
}

/** For the Marks desk actions and routes. null when not allowed; the database checks the same again. */
export async function deskContext(need: "view" | "enter" | "operate") {
  const ctx = await getActionContext({ page: "marks" });
  if (!ctx) return null;
  const rights = deskRights(ctx.profile);
  if ((need === "enter" && !rights.canEnter) || (need === "operate" && !rights.operator)) return null;
  return ctx;
}
