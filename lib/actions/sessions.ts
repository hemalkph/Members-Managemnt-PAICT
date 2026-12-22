"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError } from "@/lib/core/validation";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import type { DutyEvent, SessionState, ShiftState } from "@/lib/supabase/database.types";

// Fees, tute stock and payroll are never written from here: sessions, checks and duties only.

const uuid = z.string().uuid();
const instant = z.string().datetime({ offset: true });

function revalidateOps() {
  revalidatePath("/admin/class-ops");
  revalidatePath("/admin");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/week");
}

const sessionSchema = z
  .object({
    id: uuid.nullable(),
    version: z.number().int().nullable(),
    class_id: uuid,
    mode: z.enum(["physical", "online"]),
    starts_at: instant,
    ends_at: instant,
    centre_id: uuid.nullable(),
    exam_id: uuid.nullable(),
    topic: z.string().trim().max(200),
    link: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || v.startsWith("https://"), "The meeting link must start with https://"),
    coordinator_id: uuid.nullable(),
  })
  .refine((v) => Date.parse(v.ends_at) > Date.parse(v.starts_at), "The session must end after it starts")
  .refine((v) => Date.parse(v.ends_at) - Date.parse(v.starts_at) <= 12 * 3600_000, "A session can be at most 12 hours");
export type SessionInput = z.input<typeof sessionSchema>;

export async function saveSessionAction(input: SessionInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = sessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("save_class_session", {
    p_id: v.id,
    p_version: v.version,
    p_class: v.class_id,
    p_mode: v.mode,
    p_starts: v.starts_at,
    p_ends: v.ends_at,
    p_centre: v.mode === "physical" ? v.centre_id : null,
    p_exam: v.exam_id,
    p_topic: v.topic,
    p_link: v.mode === "online" ? v.link || null : null,
    p_coordinator: v.coordinator_id,
  });
  // Also after a refusal, which often means the screen is old.
  revalidateOps();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: v.id ? "Session saved" : "Session added", data: { id: data } };
}

const STATE_MESSAGE: Record<SessionState, string> = {
  draft: "Back to draft",
  published: "Published",
  running: "Started",
  closed: "Closed",
  cancelled: "Cancelled. Anyone on duty was told",
};

export async function setSessionStateAction(input: {
  id: string;
  version: number;
  next: SessionState;
  note: string;
}): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({
      id: uuid,
      version: z.number().int(),
      next: z.enum(["draft", "published", "running", "closed", "cancelled"]),
      note: z.string().trim().max(1000),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("set_session_state", {
    p_id: v.id,
    p_version: v.version,
    p_next: v.next,
    p_note: v.note,
  });
  revalidateOps();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: STATE_MESSAGE[v.next] };
}

const checkChange = z.object({
  id: uuid,
  done: z.boolean().optional(),
  skipped: z.boolean().optional(),
  evidence: z.string().trim().max(500).optional(),
  owner_id: uuid.nullable().optional(),
  paper_id: uuid.nullable().optional(),
  tute_ids: z.array(uuid).max(10).optional(),
});
export type CheckChange = z.input<typeof checkChange>;

/** Several ticks or edits on one session in one round trip. */
export async function updateChecksAction(sessionId: string, changes: CheckChange[]): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({ sessionId: uuid, changes: z.array(checkChange).min(1).max(20) })
    .safeParse({ sessionId, changes });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("update_session_checks", {
    p_session: parsed.data.sessionId,
    p_changes: parsed.data.changes,
  });
  revalidateOps();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Saved" };
}

const shiftSchema = z
  .object({
    id: uuid.nullable(),
    version: z.number().int().nullable(),
    session_id: uuid.nullable(),
    kind: z.enum(["class", "invigilation", "marking", "office", "meeting"]),
    starts_at: instant,
    ends_at: instant,
    assignee_id: uuid.nullable(),
    role_id: uuid.nullable(),
    venue: z.string().trim().max(120),
  })
  .refine((v) => Date.parse(v.ends_at) > Date.parse(v.starts_at), "The duty must end after it starts")
  .refine((v) => Date.parse(v.ends_at) - Date.parse(v.starts_at) <= 16 * 3600_000, "A duty can be at most 16 hours");
export type ShiftInput = z.input<typeof shiftSchema>;

export async function saveShiftAction(input: ShiftInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = shiftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("save_shift", {
    p_id: v.id,
    p_version: v.version,
    p_session: v.session_id,
    p_kind: v.kind,
    p_starts: v.starts_at,
    p_ends: v.ends_at,
    p_assignee: v.assignee_id,
    p_role: v.role_id,
    p_venue: v.venue,
  });
  revalidateOps();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: v.id ? "Duty saved" : "Duty added", data: { id: data } };
}

export async function setShiftStateAction(input: {
  id: string;
  version: number;
  next: ShiftState;
}): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({ id: uuid, version: z.number().int(), next: z.enum(["draft", "published", "cancelled"]) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("set_shift_state", {
    p_id: parsed.data.id,
    p_version: parsed.data.version,
    p_next: parsed.data.next,
  });
  revalidateOps();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return {
    ok: true,
    message:
      parsed.data.next === "published"
        ? "Published"
        : parsed.data.next === "cancelled"
          ? "Duty cancelled"
          : "Back to draft",
  };
}

/**
 * The person on duty: start, tick a check, report an issue or finish with a handover.
 * Returns the duty's new version. A tick is safe to resend after a dropped connection.
 */
export async function recordDutyAction(input: {
  shiftId: string;
  version: number;
  event: DutyEvent;
  itemId: string | null;
  note: string;
  done?: boolean;
}): Promise<ActionResult<{ version: number }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z
    .object({
      shiftId: uuid,
      version: z.number().int(),
      event: z.enum(["start", "check", "issue", "finish"]),
      itemId: uuid.nullable(),
      note: z.string().trim().max(1000),
      done: z.boolean().default(true),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("record_duty", {
    p_shift: v.shiftId,
    p_version: v.version,
    p_event: v.event,
    p_item: v.itemId,
    p_note: v.note,
    p_done: v.done,
  });
  revalidatePath(`/dashboard/duty/${v.shiftId}`);
  revalidatePath("/admin/class-ops");
  if (error) return { ok: false, error: friendlyDbError(error) };
  return {
    ok: true,
    message:
      v.event === "start"
        ? "Duty started"
        : v.event === "finish"
          ? "Duty finished"
          : v.event === "issue"
            ? "Reported"
            : "Saved",
    data: { version: data },
  };
}
