"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError } from "@/lib/core/validation";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";

// Leave and cover. Approving moves duties only: tasks and paper stages stay where they are.

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function revalidateLeave() {
  revalidatePath("/week");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin/members");
  revalidatePath("/admin/class-ops");
}

const requestSchema = z
  .object({
    from: day,
    to: day,
    reason: z.string().trim().max(500),
    covers: z.array(z.object({ shift_id: uuid, proposed_id: uuid.nullable() })).max(30),
  })
  .refine((v) => v.to >= v.from, "The last day can't be before the first");
export type LeaveInput = z.input<typeof requestSchema>;

export async function requestLeaveAction(input: LeaveInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("request_leave", {
    p_from: v.from,
    p_to: v.to,
    p_reason: v.reason,
    p_covers: v.covers,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidateLeave();
  return { ok: true, message: "Sent for approval", data: { id: data } };
}

export async function respondCoverAction(input: {
  requestId: string;
  shiftId: string;
  accept: boolean;
}): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ requestId: uuid, shiftId: uuid, accept: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("respond_cover", {
    p_request: parsed.data.requestId,
    p_shift: parsed.data.shiftId,
    p_accept: parsed.data.accept,
  });
  revalidateLeave();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.accept ? "Thanks. A planner will confirm it" : "Declined" };
}

export async function withdrawLeaveAction(id: string): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!uuid.safeParse(id).success) return { ok: false, error: "That request no longer exists" };
  const { error } = await ctx.supabase.rpc("withdraw_leave", { p_id: id });
  revalidateLeave();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Request withdrawn" };
}

export async function decideLeaveAction(input: {
  id: string;
  version: number;
  approve: boolean;
  note: string;
}): Promise<ActionResult<{ covered: number; gaps: number }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({ id: uuid, version: z.number().int(), approve: z.boolean(), note: z.string().trim().max(500) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("decide_leave", {
    p_id: v.id,
    p_version: v.version,
    p_approve: v.approve,
    p_note: v.note,
  });
  // Also after a refusal, which often means the screen is old.
  revalidateLeave();
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (!v.approve) return { ok: true, message: "Declined", data: { covered: 0, gaps: 0 } };
  const gapText =
    data.gaps === 0
      ? ""
      : data.gaps === 1
        ? ". 1 duty is now empty and yours to fill"
        : `. ${data.gaps} duties are now empty and yours to fill`;
  return { ok: true, message: `Approved${gapText}`, data: { covered: data.covered, gaps: data.gaps } };
}
