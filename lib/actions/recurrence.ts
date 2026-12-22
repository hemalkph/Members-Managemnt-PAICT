"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { firstError, idSchema, seriesSchema, type SeriesInput } from "@/lib/core/validation";
import { checkDetails, readFields, type TaskDetail } from "@/lib/tasks/types";

const revalidate = () => {
  revalidatePath("/admin/tasks");
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
};

/** Make the coming week's tasks now (also retries days that failed). */
async function generate(ctx: NonNullable<Awaited<ReturnType<typeof getActionContext>>>) {
  const { data, error } = await ctx.supabase.rpc("generate_recurring_tasks", {});
  return error ? null : (data ?? 0);
}

/**
 * Tasks editors: start or change a repeating task. Changes apply to days not yet
 * made; tasks already made stay as they are. The coming week is made straight away.
 */
export async function saveSeriesAction(input: SeriesInput): Promise<ActionResult<{ id: string; made: number | null }>> {
  const ctx = await getActionContext({ page: "tasks", edit: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = seriesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;

  const { data: assignee } = await ctx.supabase.from("profiles").select("is_active").eq("id", v.assignee_id).maybeSingle();
  if (!assignee?.is_active) return { ok: false, error: "Choose an active member." };

  let details: TaskDetail[] = [];
  if (v.type_id) {
    const { data: type } = await ctx.supabase.from("task_types").select("fields").eq("id", v.type_id).maybeSingle();
    if (!type) return { ok: false, error: "That task type no longer exists." };
    const fields = readFields(type.fields);
    if (fields.some((f) => f.kind === "file" && f.required)) {
      return { ok: false, error: "This task type needs a new file each time, so it can't repeat." };
    }
    const checked = checkDetails(fields, v.details);
    if ("error" in checked) return { ok: false, error: checked.error };
    details = checked.details;
  }

  const row = {
    title: v.title,
    description: v.description || null,
    assignee_id: v.assignee_id,
    role_id: v.role_id || null,
    type_id: v.type_id || null,
    details,
    priority: v.priority,
    quantity: v.quantity,
    frequency: v.frequency,
    weekdays: v.frequency === "weekly" ? [...new Set(v.weekdays)].sort() : [],
    month_day: v.frequency === "monthly" ? v.month_day : null,
    starts_on: v.starts_on,
    ends_on: v.ends_on || null,
  };
  const saved = v.id
    ? await ctx.supabase.from("task_series").update({ ...row, updated_at: new Date().toISOString() }).eq("id", v.id).select("id").single()
    : await ctx.supabase.from("task_series").insert({ ...row, created_by: ctx.profile.id }).select("id").single();
  if (saved.error || !saved.data) return { ok: false, error: friendlyDbError(saved.error) };

  const made = await generate(ctx);
  revalidate();
  return {
    ok: true,
    message: v.id ? "Repeating task saved" : "Repeating task set up",
    data: { id: saved.data.id, made },
  };
}

/** Pause or resume. Tasks already made are left alone. */
export async function setSeriesPausedAction(input: { id: string; paused: boolean }): Promise<ActionResult> {
  const ctx = await getActionContext({ page: "tasks", edit: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!idSchema.safeParse({ id: input.id }).success || typeof input.paused !== "boolean") return { ok: false, error: "Not found." };
  const { error } = await ctx.supabase
    .from("task_series")
    .update({ paused: input.paused, updated_at: new Date().toISOString() })
    .eq("id", input.id);
  // Also after a refusal, which often means the screen is old.
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (!input.paused) await generate(ctx);
  return { ok: true, message: input.paused ? "Paused" : "Running again" };
}

/** Stop repeating for good. Tasks already made stay. */
export async function deleteSeriesAction(input: { id: string }): Promise<ActionResult> {
  const ctx = await getActionContext({ page: "tasks", edit: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Not found." };
  const { error } = await ctx.supabase.from("task_series").delete().eq("id", parsed.data.id);
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Stopped repeating. Tasks already made are kept" };
}

/** Catch up by hand: make anything due in the coming week and retry failed days. */
export async function runRecurringNowAction(): Promise<ActionResult<{ made: number }>> {
  const ctx = await getActionContext({ page: "tasks", edit: true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const made = await generate(ctx);
  revalidate();
  if (made === null) return { ok: false, error: "Couldn't make the tasks. Try again." };
  return { ok: true, message: made ? `${made} task${made === 1 ? "" : "s"} made` : "Nothing new to make", data: { made } };
}
