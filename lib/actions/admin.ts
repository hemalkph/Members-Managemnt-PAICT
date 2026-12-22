"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { getActionContext, mainAdminUnlocked, NOT_ALLOWED } from "@/lib/auth";
import { sameStoredAccess, toStoredAccess, type PageAccessMap, type PageKey } from "@/lib/auth/page-access";
import { getSiteUrl } from "@/lib/core/env";
import { currentMonthKey, dateToMonthKey } from "@/lib/core/month";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import {
  adminResetPasswordSchema,
  fieldErrorsOf,
  firstError,
  idSchema,
  memberActiveSchema,
  memberCreateSchema,
  memberUpdateSchema,
  reviewLimitSchema,
  reviewSchema,
  roleSchema,
  sectionSchema,
  type AdminResetPasswordInput,
  type MemberCreateInput,
  type MemberUpdateInput,
  type ReviewInput,
  type RoleInput,
  type SectionInput,
} from "@/lib/core/validation";

type AdminCtx = NonNullable<Awaited<ReturnType<typeof getActionContext>>>;

/** Admin actions check the page they belong to (with edit rights). */
async function adminCtx(page: PageKey) {
  return getActionContext({ page, edit: true });
}

/**
 * The member an admin is about to change, or an error when not allowed: only a
 * main admin who entered the two-step code may change a main admin's account
 * (the database enforces the same for profile changes).
 */
async function targetMember(ctx: AdminCtx, id: string): Promise<{ full_name: string } | { error: string }> {
  const { data: target } = await ctx.supabase
    .from("profiles")
    .select("full_name, is_main_admin")
    .eq("id", id)
    .maybeSingle();
  if (!target) return { error: "Member not found." };
  if (target.is_main_admin && !(await mainAdminUnlocked(ctx.profile))) {
    return { error: "Only a main admin can change a main admin's account." };
  }
  return target;
}

async function syncRoles(ctx: AdminCtx, userId: string, roleIds: string[]) {
  const wanted = [...new Set(roleIds)];
  const { data: current, error: readError } = await ctx.supabase
    .from("member_roles")
    .select("role_id")
    .eq("user_id", userId);
  if (readError) return readError;

  const have = new Set((current ?? []).map((r) => r.role_id));
  const toRemove = [...have].filter((id) => !wanted.includes(id));
  const toAdd = wanted.filter((id) => !have.has(id));

  if (toRemove.length > 0) {
    const { error } = await ctx.supabase.from("member_roles").delete().eq("user_id", userId).in("role_id", toRemove);
    if (error) return error;
  }
  if (toAdd.length > 0) {
    const { error } = await ctx.supabase
      .from("member_roles")
      .insert(toAdd.map((role_id) => ({ user_id: userId, role_id })));
    if (error) return error;
  }
  return null;
}

function revalidateMembers(id?: string) {
  revalidatePath("/admin", "layout");
  if (id) revalidatePath(`/admin/members/${id}`);
}

// ---------------------------------------------------------------- members

export async function createMemberAction(input: MemberCreateInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await adminCtx("members");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = memberCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  // Only main admins (with two-step done) can create an admin account, so an
  // ordinary admin can't mint an unrestricted admin to bypass page_access.
  if (v.is_admin && !(await mainAdminUnlocked(ctx.profile))) {
    return { ok: false, error: "Only a main admin can give admin access." };
  }

  if (!hasServiceRoleKey()) {
    return { ok: false, error: "Adding members needs SUPABASE_SERVICE_ROLE_KEY on the server. See the README." };
  }
  const admin = createAdminClient();

  const result =
    v.mode === "invite"
      ? await admin.auth.admin.inviteUserByEmail(v.email, {
        data: { full_name: v.full_name },
        redirectTo: `${getSiteUrl()}/auth/confirm?next=/reset-password`,
      })
      : await admin.auth.admin.createUser({
        email: v.email,
        password: v.password,
        email_confirm: true,
        user_metadata: { full_name: v.full_name },
      });

  if (result.error || !result.data.user) {
    const message = result.error?.message ?? "";
    if (/already|registered|exists/i.test(message)) {
      return { ok: false, error: "A member with this email already exists.", fieldErrors: { email: ["Already in use"] } };
    }
    if (/rate limit/i.test(message)) {
      return { ok: false, error: "Too many emails sent. Try again later or use “Set a password” instead." };
    }
    return { ok: false, error: "Could not create the member. Please try again." };
  }

  // The account exists from here, even if a later step fails.
  revalidateMembers();
  const userId = result.data.user.id;
  const { error: profileError } = await ctx.supabase
    .from("profiles")
    .update({
      full_name: v.full_name,
      phone: v.phone || null,
      whatsapp: v.whatsapp || null,
      nic: v.nic || null,
      is_admin: v.is_admin,
    })
    .eq("id", userId);
  if (profileError) return { ok: false, error: friendlyDbError(profileError) };

  const rolesError = await syncRoles(ctx, userId, v.role_ids);
  if (rolesError) return { ok: false, error: "Member created, but roles could not be saved." };

  if (v.pay_start === "next") {
    const { error } = await ctx.supabase.rpc("set_member_pay_start", { p_user: userId, p_next: true });
    if (error) return { ok: false, error: "Member created, but “Paid from next month” could not be saved." };
  }

  await ctx.supabase.rpc("log_event", { p_action: "member.created", p_target: userId });
  return {
    ok: true,
    message: v.mode === "invite" ? `Invite sent to ${v.email}` : "Member created. Share the password with them.",
    data: { id: userId },
  };
}

export async function updateMemberAction(input: MemberUpdateInput): Promise<ActionResult> {
  const ctx = await adminCtx("members");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = memberUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;

  if (v.id === ctx.profile.id && !v.is_admin) {
    return { ok: false, error: "You can't remove your own admin access." };
  }

  const { data: target } = await ctx.supabase
    .from("profiles")
    .select("is_admin, is_main_admin, page_access")
    .eq("id", v.id)
    .maybeSingle();
  if (!target) return { ok: false, error: "Member not found." };

  const isMain = await mainAdminUnlocked(ctx.profile);
  if (target.is_main_admin && !isMain) {
    return { ok: false, error: "Only a main admin can change a main admin's account." };
  }
  if (target.is_admin !== v.is_admin && !isMain) {
    return { ok: false, error: "Only a main admin can change admin access." };
  }

  // Page access: only main admins (with two-step done) can change it; the
  // database checks the same. Saved as null when it matches the defaults.
  let pageAccessUpdate: { page_access: PageAccessMap | null } | Record<string, never> = {};
  if (v.page_access && isMain) {
    const account = { is_admin: v.is_admin, is_main_admin: target.is_main_admin };
    const stored = target.is_main_admin ? null : toStoredAccess(account, v.page_access as PageAccessMap);
    if (!sameStoredAccess(stored, target.page_access)) pageAccessUpdate = { page_access: stored };
  }

  const { error } = await ctx.supabase
    .from("profiles")
    .update({
      full_name: v.full_name,
      phone: v.phone || null,
      whatsapp: v.whatsapp || null,
      nic: v.nic || null,
      is_admin: v.is_admin,
      ...pageAccessUpdate,
    })
    .eq("id", v.id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  // Saved from here, even if the roles or pay start fail.
  revalidateMembers(v.id);

  const rolesError = await syncRoles(ctx, v.id, v.role_ids);
  if (rolesError) return { ok: false, error: friendlyDbError(rolesError) };

  if (v.pay_start) {
    const { data: start } = await ctx.supabase
      .from("member_pay_starts")
      .select("from_month")
      .eq("user_id", v.id)
      .maybeSingle();
    const startsNext = Boolean(start && dateToMonthKey(start.from_month) > currentMonthKey());
    if (startsNext !== (v.pay_start === "next")) {
      const { error } = await ctx.supabase.rpc("set_member_pay_start", { p_user: v.id, p_next: v.pay_start === "next" });
      if (error) return { ok: false, error: friendlyDbError(error) };
    }
  }

  return { ok: true, message: "Member saved" };
}

export async function setMemberActiveAction(input: { id: string; active: boolean }): Promise<ActionResult> {
  const ctx = await adminCtx("members");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = memberActiveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid member." };
  const { id, active } = parsed.data;
  if (id === ctx.profile.id) return { ok: false, error: "You can't deactivate your own account." };
  const target = await targetMember(ctx, id);
  if ("error" in target) return { ok: false, error: target.error };

  const { data: changed, error } = await ctx.supabase
    .from("profiles")
    .update({ is_active: active })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error) };
  // Nothing changed (not allowed or gone): don't touch the Auth account either.
  if (!changed?.length) return { ok: false, error: NOT_ALLOWED };

  // Also block / unblock sign-in at the Auth level when the service key is set.
  if (hasServiceRoleKey()) {
    await createAdminClient().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  }

  revalidateMembers(id);
  return { ok: true, message: active ? "Member reactivated" : "Member deactivated" };
}

/** A main admin sets a new password for another member (needs the service role key). */
export async function resetMemberPasswordAction(input: AdminResetPasswordInput): Promise<ActionResult> {
  // Only main admins (Owner and Manager) with the two-step code reset passwords.
  const ctx = await getActionContext({ page: "members", edit: true, mainAdmin: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = adminResetPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, password } = parsed.data;

  if (id === ctx.profile.id) {
    return { ok: false, error: "To change your own password, use “Forgot password” on the login page." };
  }
  if (!hasServiceRoleKey()) {
    return { ok: false, error: "Resetting passwords needs SUPABASE_SERVICE_ROLE_KEY on the server. See the README." };
  }

  // A main admin's password can only be reset by a main admin (with the two-step code):
  // otherwise an ordinary admin could sign in as them and take over main-admin powers.
  const target = await targetMember(ctx, id);
  if ("error" in target) return { ok: false, error: target.error };

  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (error) return { ok: false, error: "Could not reset the password. Please try again." };

  // Recorded in the activity log (the password itself is never stored there).
  await ctx.supabase.rpc("log_event", { p_action: "member.password_reset", p_target: id });

  return { ok: true, message: `Password reset for ${target.full_name || "the member"}` };
}

// ---------------------------------------------------------------- review

export async function reviewSubmissionsAction(
  input: ReviewInput,
): Promise<ActionResult<{ count: number; items: { id: string; seen: string }[] }>> {
  const ctx = await adminCtx("review");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };

  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const { items, decision, comment, quantity } = parsed.data;

  // Ordinary admins don't review their own work (the database refuses it too).
  const ownOnly = !(await mainAdminUnlocked(ctx.profile));
  const { data: rows } = await ctx.supabase
    .from("submissions")
    .select("id, user_id")
    .in(
      "id",
      items.map((i) => i.id),
    );
  const own = new Set((rows ?? []).filter((r) => ownOnly && r.user_id === ctx.profile.id).map((r) => r.id));

  // Each row is updated only if it is unchanged since the reviewer opened it, so a
  // member can't change the quantity or type of work between viewing and approving.
  const results = await Promise.all(
    items
      .filter((i) => !own.has(i.id))
      .map((i) =>
        ctx.supabase
          .from("submissions")
          .update({ status: decision, admin_comment: comment || null, ...(quantity !== undefined && { quantity }) })
          .eq("id", i.id)
          .eq("updated_at", i.seen)
          .select("id, updated_at"),
      ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, error: friendlyDbError(failed.error) };

  const count = results.reduce((n, r) => n + (r.data?.length ?? 0), 0);
  const changed = items.length - own.size - count;
  revalidatePath("/admin", "layout");
  revalidatePath("/work");
  revalidatePath("/dashboard");

  const verb = decision === "approved" ? "Approved" : decision === "rejected" ? "Rejected" : "Moved back to pending";
  const notes = [
    changed > 0 &&
    `${changed} changed since you opened the page and ${changed === 1 ? "was" : "were"} skipped. Check ${changed === 1 ? "it" : "them"} again.`,
    own.size > 0 && `${own.size} of your own skipped: another admin must review your work.`,
  ].filter(Boolean);
  if (count === 0 && notes.length > 0) return { ok: false, error: notes.join(" ") };
  return {
    ok: true,
    message: [`${verb} ${count} submission${count === 1 ? "" : "s"}.`, ...notes].join(" "),
    // The new "last updated" times, so Undo can move them back to pending.
    data: { count, items: results.flatMap((r) => (r.data ?? []).map((d) => ({ id: d.id, seen: d.updated_at }))) },
  };
}

export async function setReviewLimitAction(hours: number): Promise<ActionResult> {
  const ctx = await adminCtx("review");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = reviewLimitSchema.safeParse(hours);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("review_limit_set", { p_hours: parsed.data });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath("/admin/review");
  revalidatePath("/work");
  return { ok: true, message: `Reviews should now be done within ${parsed.data} hours.` };
}

// ---------------------------------------------------------------- sections & roles

export async function saveSectionAction(input: SectionInput): Promise<ActionResult> {
  const ctx = await adminCtx("structure");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = sectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, name, description } = parsed.data;

  let error;
  if (id) {
    ({ error } = await ctx.supabase.from("sections").update({ name, description: description || null }).eq("id", id));
  } else {
    const { data: last } = await ctx.supabase
      .from("sections")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    ({ error } = await ctx.supabase
      .from("sections")
      .insert({ name, description: description || null, sort_order: (last?.sort_order ?? 0) + 1 }));
  }
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePath("/", "layout");
  return { ok: true, message: id ? "Section renamed" : "Section added" };
}

export async function deleteSectionAction(input: { id: string }): Promise<ActionResult> {
  const ctx = await adminCtx("structure");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid section." };

  const { error } = await ctx.supabase.from("sections").delete().eq("id", parsed.data.id);
  if (error) {
    return {
      ok: false,
      error:
        error.code === "23503"
          ? "Some roles in this section already have logged work, so it can't be deleted. Rename it instead."
          : friendlyDbError(error),
    };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Section deleted" };
}

export async function saveRoleAction(input: RoleInput): Promise<ActionResult> {
  const ctx = await adminCtx("structure");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = roleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error), fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, section_id, name, description } = parsed.data;

  let error;
  if (id) {
    ({ error } = await ctx.supabase
      .from("roles")
      .update({ name, section_id, description: description || null })
      .eq("id", id));
  } else {
    const { data: last } = await ctx.supabase
      .from("roles")
      .select("sort_order")
      .eq("section_id", section_id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    ({ error } = await ctx.supabase
      .from("roles")
      .insert({ name, section_id, description: description || null, sort_order: (last?.sort_order ?? 0) + 1 }));
  }
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePath("/", "layout");
  return { ok: true, message: id ? "Role saved" : "Role added" };
}

export async function deleteRoleAction(input: { id: string }): Promise<ActionResult> {
  const ctx = await adminCtx("structure");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid role." };

  const { error } = await ctx.supabase.from("roles").delete().eq("id", parsed.data.id);
  if (error) {
    return {
      ok: false,
      error:
        error.code === "23503"
          ? "This role already has logged work, so it can't be deleted. Rename it instead."
          : friendlyDbError(error),
    };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Role deleted" };
}
