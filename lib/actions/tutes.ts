"use server";

import { revalidatePath } from "next/cache";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { isMonthKey, monthKeyToDate } from "@/lib/core/month";
import { TUTE_COVERS_BUCKET } from "@/lib/core/storage";
import {
  firstError,
  idSchema,
  tuteCountManySchema,
  tuteCountSchema,
  tuteArrivedSchema,
  tuteClassTuteSchema,
  tuteCoverSchema,
  tuteDamagedSchema,
  tuteFindSchema,
  tuteGiveHeadsSchema,
  tuteGiveSchema,
  tuteLaterSchema,
  tuteOrderSchema,
  tutePlaceSchema,
  tuteTakeBackSchema,
  tuteJobStatusSchema,
  tutePrinterSchema,
  tutePrintJobUpdateSchema,
  tuteReceiveSchema,
  tuteSaveSchema,
  type TuteCountInput,
  type TuteCountManyInput,
  type TuteArrivedInput,
  type TuteClassTuteInput,
  type TuteCoverInput,
  type TuteDamagedInput,
  type TuteGiveHeadsInput,
  type TuteGiveInput,
  type TuteLaterInput,
  type TuteOrderInput,
  type TutePlaceInput,
  type TuteTakeBackInput,
  type TuteJobStatusInput,
  type TutePrinterInput,
  type TutePrintJobUpdateInput,
  type TuteReceiveInput,
  type TuteSaveInput,
} from "@/lib/core/validation";
import type { GiveStudent } from "@/lib/supabase/database.types";

export type FoundTuteStudent = { id: string; name: string; classId: string; className: string };

const editor = () => getActionContext({ page: "tutes", edit: true });

function revalidate() {
  revalidatePath("/admin/tutes");
  revalidatePath("/admin/fee-reminders");
  revalidatePath("/library");
}

/** Shelf count. The first count of a tute is its opening stock. */
export async function countTuteAction(input: TuteCountInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteCountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: change, error } = await ctx.supabase.rpc("tute_stock_count", {
    p_tute: parsed.data.tute_id,
    p_counted: parsed.data.counted,
    p_note: parsed.data.note,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return {
    ok: true,
    message:
      change === 0
        ? "The count was right already"
        : `${parsed.data.counted} on the shelf (${change > 0 ? "+" : ""}${change})`,
  };
}

/** Count all: saves each shelf count in turn and stops at the first problem. */
export async function countTutesAction(input: TuteCountManyInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteCountManySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  let saved = 0;
  for (const c of parsed.data) {
    const { error } = await ctx.supabase.rpc("tute_stock_count", {
      p_tute: c.tute_id,
      p_counted: c.counted,
      p_note: "",
    });
    if (error) {
      if (saved > 0) revalidate();
      return {
        ok: false,
        error: saved > 0 ? `${saved} saved, then: ${friendlyDbError(error)}` : friendlyDbError(error),
      };
    }
    saved += 1;
  }
  revalidate();
  return { ok: true, message: `${saved} count${saved === 1 ? "" : "s"} saved` };
}

/** Damaged copies leave the shelf. */
export async function damagedTuteAction(input: TuteDamagedInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteDamagedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: left, error } = await ctx.supabase.rpc("tute_stock_issue", {
    p_tute: parsed.data.tute_id,
    p_qty: parsed.data.qty,
    p_kind: "damaged",
    p_class: null,
    p_month: monthKeyToDate(parsed.data.month),
    p_note: parsed.data.note,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: `${parsed.data.qty} damaged, ${left} left` };
}

// ---------------------------------------------------------------------------
// Giving out, class by class. These do not revalidate: names are ticked quickly one after another, and the page
// reads everything again once when the person pauses.
// ---------------------------------------------------------------------------

/** The names in a class folder, with the tutes each one has. */
export async function loadTuteStudentsAction(class_id: string, month: string): Promise<ActionResult<GiveStudent[]>> {
  const ctx = await getActionContext({ page: "tutes" });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const id = idSchema.safeParse({ id: class_id });
  if (!id.success || !isMonthKey(month)) return { ok: false, error: "Open the class again." };
  const { data, error } = await ctx.supabase.rpc("tute_give_students", { p_class: id.data.id, p_month: monthKeyToDate(month) });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data ?? [] };
}

/** Students of every class whose name or phone number matches. */
export async function findTuteStudentsAction(month: string, text: string): Promise<ActionResult<FoundTuteStudent[]>> {
  const ctx = await getActionContext({ page: "tutes" });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteFindSchema.safeParse({ month, text });
  if (!parsed.success) return { ok: true, data: [] };
  const { data, error } = await ctx.supabase.rpc("tute_give_find", { p_month: monthKeyToDate(parsed.data.month), p_text: parsed.data.text });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: (data ?? []).map((s) => ({ id: s.id, name: s.name, classId: s.class_id, className: s.class_name })) };
}

/** Give these students every tute of their folder they do not have yet. */
export async function giveTutesAction(input: TuteGiveInput): Promise<ActionResult<{ given: number; owed: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteGiveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { class_id, month, students, request_id } = parsed.data;
  const { data, error } = await ctx.supabase.rpc("tute_give", {
    p_class: class_id,
    p_month: monthKeyToDate(month),
    p_students: students,
    p_request: request_id,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data! };
}

/** Give a counted room its tutes, without names. */
export async function giveHeadsAction(input: TuteGiveHeadsInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteGiveHeadsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { class_id, month, tute_ids, heads, request_id } = parsed.data;
  const { error } = await ctx.supabase.rpc("tute_give_heads", {
    p_class: class_id,
    p_month: monthKeyToDate(month),
    p_tutes: tute_ids,
    p_heads: heads,
    p_request: request_id,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true };
}

/** New copies for the students who could not get one before. Answers how many got theirs. */
export async function giveOwedTutesAction(input: TuteClassTuteInput): Promise<ActionResult<number>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteClassTuteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { class_id, month, tute_id } = parsed.data;
  const { data, error } = await ctx.supabase.rpc("tute_give_owed", { p_class: class_id, p_month: monthKeyToDate(month), p_tute: tute_id });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data ?? 0 };
}

/** Put copies back: what one student got last, or everything one tap gave. */
export async function takeBackTutesAction(input: TuteTakeBackInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteTakeBackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { class_id, month, student, request_id } = parsed.data;
  const { error } = await ctx.supabase.rpc("tute_take_back", {
    p_class: class_id,
    p_month: monthKeyToDate(month),
    p_students: student ? [student] : null,
    p_request: request_id ?? null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true };
}

/** Keep a tute in the folder without giving it yet, or start giving it. */
export async function giveTuteLaterAction(input: TuteLaterInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteLaterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { class_id, month, tute_id, later } = parsed.data;
  const { error } = await ctx.supabase.rpc("tute_give_later", { p_class: class_id, p_month: monthKeyToDate(month), p_tute: tute_id, p_later: later });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true };
}

/** Add a tute to the shelf, or edit one (name, code, in use, settings, Paper Library PDF). */
export async function saveTuteAction(input: TuteSaveInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: tid, error } = await ctx.supabase.rpc("tute_save", {
    p_id: parsed.data.id ?? null,
    p_name: parsed.data.name,
    p_code: parsed.data.code,
    p_is_active: parsed.data.is_active,
    p_pages: parsed.data.pages,
    p_reorder_level: parsed.data.reorder_level,
    p_print_batch: parsed.data.print_batch,
    p_paper_id: parsed.data.paper_id,
    p_opening_stock: parsed.data.id ? null : (parsed.data.opening_stock ?? null),
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  let scheduled = 0;
  const classIds = !parsed.data.id ? [...new Set(parsed.data.schedule_class_ids ?? [])] : [];
  if (tid && classIds.length > 0 && parsed.data.schedule_month) {
    const monthDate = monthKeyToDate(parsed.data.schedule_month);
    for (const classId of classIds) {
      const { error: attachErr } = await ctx.supabase.rpc("class_month_tute_attach", {
        p_class_id: classId,
        p_month: monthDate,
        p_tute_id: tid,
        p_note: "",
      });
      if (attachErr) {
        revalidate();
        return {
          ok: false,
          error: `Added "${parsed.data.name}", but could not schedule it: ${friendlyDbError(attachErr)}`,
        };
      }
      scheduled += 1;
    }
  }

  revalidate();
  const savedId = tid ?? parsed.data.id ?? "";
  if (parsed.data.id) return { ok: true, message: "Tute saved", data: { id: savedId } };
  const extras: string[] = [];
  if (parsed.data.opening_stock && parsed.data.opening_stock > 0) extras.push(`${parsed.data.opening_stock} on hand`);
  if (scheduled > 0) extras.push(`scheduled for ${scheduled} class${scheduled === 1 ? "" : "es"}`);
  return {
    ok: true,
    message: extras.length > 0 ? `Added "${parsed.data.name}" (${extras.join(" · ")})` : `Added "${parsed.data.name}"`,
    data: { id: savedId },
  };
}

/** Delete a tute that has no stock, print or post history. */
export async function deleteTuteAction(id: string): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: existing } = await ctx.supabase
    .from("class_tutes")
    .select("cover_path")
    .eq("id", parsed.data.id)
    .maybeSingle();

  const { error } = await ctx.supabase.rpc("class_tute_delete", { p_id: parsed.data.id });
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (existing?.cover_path) {
    await ctx.supabase.storage.from(TUTE_COVERS_BUCKET).remove([existing.cover_path]);
  }
  revalidate();
  return { ok: true, message: "Tute deleted" };
}

/** Set or clear where a tute stands in the store room (shelf label and bay). */
export async function setTutePlaceAction(input: TutePlaceInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tutePlaceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { tute_id, rack_shelf, rack_slot } = parsed.data;
  const { error } = await ctx.supabase.rpc("tute_set_place", { p_id: tute_id, p_shelf: rack_shelf, p_slot: rack_slot });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: rack_shelf ? "Shelf place saved" : "Shelf place cleared" };
}

/** Save or remove a tute's cover photo after client upload to tute-covers/<tute_id>/... */
export async function setTuteCoverAction(input: TuteCoverInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteCoverSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { tute_id, path } = parsed.data;
  if (path && (!path.startsWith(`${tute_id}/`) || path.includes(".."))) {
    return { ok: false, error: "Invalid cover image." };
  }

  const { data: oldPath, error } = await ctx.supabase.rpc("tute_set_cover", {
    p_id: tute_id,
    p_path: path,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  if (oldPath && oldPath !== path) {
    await ctx.supabase.storage.from(TUTE_COVERS_BUCKET).remove([oldPath]);
  }
  revalidate();
  return { ok: true, message: path ? "Cover photo updated" : "Cover photo removed" };
}

export async function savePrinterAction(input: TutePrinterInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tutePrinterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("tute_printer_save", {
    p_id: parsed.data.id ?? null,
    p_name: parsed.data.name,
    p_phone: parsed.data.phone,
    p_notes: parsed.data.notes,
    p_usual_days: parsed.data.usual_days,
    p_is_active: parsed.data.is_active,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: parsed.data.id ? "Printer updated" : `Added printer "${parsed.data.name}"` };
}

/** Order the ticked tutes from one printer. Answers the new orders, so Undo can cancel them. */
export async function orderTutesAction(input: TuteOrderInput): Promise<ActionResult<string[]>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteOrderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { items, printer_id, due_date, note } = parsed.data;
  const ids: string[] = [];
  for (const item of items) {
    const { data: id, error } = await ctx.supabase.rpc("tute_print_job_create", {
      p_tute: item.tute_id,
      p_qty: item.qty,
      p_printer: printer_id,
      p_due_date: due_date,
      p_note: note,
    });
    if (error || !id) {
      if (ids.length) revalidate();
      return { ok: false, error: ids.length ? `${ids.length} ordered, then: ${friendlyDbError(error)}` : friendlyDbError(error) };
    }
    ids.push(id);
  }
  revalidate();
  return { ok: true, message: `${ids.length} ${ids.length === 1 ? "tute" : "tutes"} ordered`, data: ids };
}

export async function updatePrintJobAction(input: TutePrintJobUpdateInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tutePrintJobUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("tute_print_job_update", {
    p_id: parsed.data.id,
    p_qty: parsed.data.qty,
    p_printer: parsed.data.printer_id,
    p_due_date: parsed.data.due_date,
    p_cost: parsed.data.cost,
    p_note: parsed.data.note,
  });
  // Also after a refusal, which often means the screen is old.
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Print job updated" };
}

export async function receivePrintJobAction(input: TuteReceiveInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteReceiveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: total, error } = await ctx.supabase.rpc("tute_print_job_receive", {
    p_id: parsed.data.id,
    p_qty: parsed.data.qty,
    p_cost: parsed.data.cost ?? null,
  });
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: `Received ${parsed.data.qty} copies (${total} so far)` };
}

/** Copies that came without an order here: the order is written down and received in one go. */
export async function receiveTuteAction(input: TuteArrivedInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteArrivedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data: job, error } = await ctx.supabase.rpc("tute_print_job_create", {
    p_tute: parsed.data.tute_id,
    p_qty: parsed.data.qty,
    p_cost: parsed.data.cost,
  });
  if (error || !job) return { ok: false, error: friendlyDbError(error) };
  const { error: late } = await ctx.supabase.rpc("tute_print_job_receive", { p_id: job, p_qty: parsed.data.qty, p_cost: parsed.data.cost });
  revalidate();
  if (late) return { ok: false, error: `The order is saved, but the copies are not on the shelf yet: ${friendlyDbError(late)}` };
  return { ok: true, message: `${parsed.data.qty} new copies on the shelf` };
}

export async function setPrintJobStatusAction(input: TuteJobStatusInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = tuteJobStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("tute_print_job_set_status", {
    p_id: parsed.data.id,
    p_status: parsed.data.status,
  });
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: parsed.data.status === "printing" ? "Marked as printing" : "Print job cancelled" };
}
