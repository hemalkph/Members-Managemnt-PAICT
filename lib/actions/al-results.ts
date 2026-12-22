"use server";

import { revalidatePath } from "next/cache";
import { alActionContext } from "@/lib/al-results/access";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import {
  alApproveSubmissionSchema,
  alAssignStudentsSchema,
  alCheckAgainSchema,
  alAutoDistributeSchema,
  alCampaignCreateSchema,
  alCampaignSettingsSchema,
  alClaimNextSchema,
  alExportLogSchema,
  alHelperSchema,
  alImportBatchSchema,
  alMessageSaveSchema,
  alPublicSubmissionSchema,
  alRejectSubmissionSchema,
  alStudentResultSaveSchema,
  firstError,
  uuid,
  type AlApproveSubmissionInput,
  type AlAssignStudentsInput,
  type AlCheckAgainInput,
  type AlAutoDistributeInput,
  type AlCampaignCreateInput,
  type AlCampaignSettingsInput,
  type AlClaimNextInput,
  type AlExportLogInput,
  type AlHelperInput,
  type AlImportBatchInput,
  type AlMessageSaveInput,
  type AlPublicSubmissionInput,
  type AlRejectSubmissionInput,
  type AlStudentResultSaveInput,
} from "@/lib/core/validation";
import type { CallKind, CallLog, CallOutcome } from "@/lib/al-results/calls";
import type { AlContact } from "@/lib/al-results/contact";
import { classifyStudentNic } from "@/lib/al-results/parse-students";
import { formatResultSummary, isIctSubjectName } from "@/lib/al-results/types";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { allRows } from "@/lib/supabase/all-rows";
import type { TablesUpdate } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

const editor = () => getActionContext({ page: "al_results", edit: true });

function revalidate() {
  revalidatePath("/admin/al-results");
}

export async function createAlCampaignAction(
  input: AlCampaignCreateInput,
): Promise<ActionResult<{ id: string; examYear: number; title: string; publicToken: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alCampaignCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase
    .from("al_campaigns")
    .insert({
      exam_year: parsed.data.exam_year,
      title: parsed.data.title,
      created_by: ctx.profile.id,
    })
    .select("id, exam_year, title, public_token")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `A campaign for ${parsed.data.exam_year} A/L already exists.` };
    }
    return { ok: false, error: friendlyDbError(error) };
  }

  revalidate();
  return {
    ok: true,
    message: `Created ${data.title}`,
    data: {
      id: data.id,
      examYear: data.exam_year,
      title: data.title,
      publicToken: data.public_token,
    },
  };
}

export async function updateAlCampaignSettingsAction(
  input: AlCampaignSettingsInput,
): Promise<ActionResult<{ publicFormOpen: boolean }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alCampaignSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase
    .from("al_campaigns")
    .update({ public_form_open: parsed.data.public_form_open, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.campaign_id);

  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return {
    ok: true,
    message: parsed.data.public_form_open ? "Student submission link opened" : "Student submission link paused",
    data: { publicFormOpen: parsed.data.public_form_open },
  };
}

export async function rotateAlCampaignTokenAction(
  campaignId: string,
): Promise<ActionResult<{ publicToken: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(campaignId);
  if (!parsed.success) return { ok: false, error: "Invalid campaign id." };

  const newToken = crypto.randomUUID();
  const { data, error } = await ctx.supabase
    .from("al_campaigns")
    .update({ public_token: newToken, updated_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .select("public_token")
    .single();

  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return {
    ok: true,
    message: "Generated a fresh submission link (old link disabled)",
    data: { publicToken: data.public_token },
  };
}

/** Turn the no-login progress page link on (a new link each time, the old one stops) or off. */
export async function setAlProgressLinkAction(input: {
  campaign_id: string;
  on: boolean;
}): Promise<ActionResult<{ progressToken: string | null }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(input?.campaign_id);
  if (!parsed.success || typeof input.on !== "boolean") return { ok: false, error: "Invalid campaign id." };

  const { data, error } = await ctx.supabase.rpc("al_progress_link_set", { p_campaign: parsed.data, p_on: input.on });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return {
    ok: true,
    message: input.on ? "Progress link ready, the old one no longer works" : "Progress link turned off",
    data: { progressToken: data ?? null },
  };
}

/** Show or hide phone and WhatsApp numbers for whoever holds the progress link. */
export async function setAlProgressContactsAction(input: { campaign_id: string; on: boolean }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(input?.campaign_id);
  if (!parsed.success || typeof input.on !== "boolean") return { ok: false, error: "Invalid campaign id." };

  const { error } = await ctx.supabase.rpc("al_progress_contacts_set", { p_campaign: parsed.data, p_on: input.on });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: input.on ? "The progress link now shows contact numbers" : "Contact numbers are hidden on the progress link" };
}

/** Let whoever holds the progress link call students and record what happened, or stop them. */
export async function setAlProgressCallingAction(input: { campaign_id: string; on: boolean }): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(input?.campaign_id);
  if (!parsed.success || typeof input.on !== "boolean") return { ok: false, error: "Invalid campaign id." };

  const { error } = await ctx.supabase.rpc("al_progress_calling_set", { p_campaign: parsed.data, p_on: input.on });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: input.on ? "The progress link now has a Calls tab" : "Calling is off on the progress link" };
}

/** Public, no login: one student's numbers for the progress page. No data when the link or its contact switch is off. */
export async function getAlProgressContactAction(token: string, studentId: string): Promise<ActionResult<AlContact | null>> {
  const link = uuid.safeParse(token);
  const student = uuid.safeParse(studentId);
  if (!link.success || !student.success) return { ok: false, error: "This link has changed." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("al_progress_contact", { p_token: link.data, p_student: student.data });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: data as AlContact | null };
}

/** The batch's calls for the export columns: no numbers and no notes. */
export async function getAlCallLogAction(campaignId: string): Promise<ActionResult<CallLog>> {
  const ctx = await alActionContext();
  if (!ctx || ctx.role === "helper") return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(campaignId);
  if (!parsed.success) return { ok: false, error: "Invalid campaign id." };
  try {
    const [calls, cards] = await Promise.all([
      allRows((from, to) =>
        ctx.supabase
          .from("al_calls")
          .select("student_id, kind, outcome, caller, started_at")
          .eq("campaign_id", parsed.data)
          .is("undone_at", null)
          .order("id")
          .range(from, to),
      ),
      allRows((from, to) =>
        ctx.supabase
          .from("al_call_cards")
          .select("student_id, publish_ok, photo_received")
          .eq("campaign_id", parsed.data)
          .order("student_id")
          .range(from, to),
      ),
    ]);
    return {
      ok: true,
      data: {
        rows: calls.map((k) => ({
          studentId: k.student_id,
          kind: k.kind as CallKind,
          outcome: k.outcome as CallOutcome | null,
          caller: k.caller,
          startedAt: k.started_at,
        })),
        cards: cards.map((c) => ({ studentId: c.student_id, publishOk: c.publish_ok, photoReceived: c.photo_received })),
      },
    };
  } catch {
    return { ok: false, error: "Could not read the calls" };
  }
}

export async function importAlStudentsBatchAction(
  input: AlImportBatchInput,
): Promise<ActionResult<{ saved: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alImportBatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const d = parsed.data;
  const { data, error } = await ctx.supabase.rpc("al_campaign_import", {
    p_campaign_id: d.campaign_id,
    p_file_name: d.file_name,
    p_raw_count: d.raw_row_count,
    p_duplicates_merged: d.duplicates_merged,
    p_rows: d.rows,
    p_mode: d.mode,
    p_finalize: d.finalize,
    p_import_id: d.import_id,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  if (d.finalize) revalidate();
  return { ok: true, data: { saved: Number(data ?? 0) } };
}

export async function saveAlStudentResultAction(
  input: AlStudentResultSaveInput,
): Promise<ActionResult<{ updatedAt: string }>> {
  const ctx = await alActionContext();
  if (!ctx || ctx.role === "viewer") return { ok: false, error: NOT_ALLOWED };
  const parsed = alStudentResultSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const d = parsed.data;
  const cleanSubjects = d.subjects
    .map((s) => ({ name: s.name.trim(), grade: s.grade.trim().toUpperCase() }))
    .filter((s) => s.name || s.grade);

  // Sync ICT grade from subjects if not explicitly selected.
  let ictGrade = d.ict_grade;
  if (!ictGrade) {
    const ictSub = cleanSubjects.find((s) => isIctSubjectName(s.name) && s.grade);
    if (ictSub && ["A", "B", "C", "S", "F", "AB", "W", "X"].includes(ictSub.grade)) {
      ictGrade = ictSub.grade as typeof ictGrade;
    }
  }

  const summary = d.result_summary.trim() || formatResultSummary(cleanSubjects);
  const nowIso = new Date().toISOString();

  // Helpers save results only, through one database function that checks the student is theirs.
  if (ctx.role === "helper") {
    if (d.nic !== undefined || d.assigned_to !== undefined || d.result_verified) {
      return { ok: false, error: "Only A/L Results admins can change this." };
    }
    const { data: savedAt, error: saveError } = await ctx.supabase.rpc("al_helper_save_result", {
      p_student_id: d.student_id,
      p_result: {
        // A helper's own student is never put back in the queue by saving it.
        check_status: d.check_status === "pending" ? "in_progress" : d.check_status,
        followup_notes: d.followup_notes,
        result_source: d.result_source,
        exam_index_number: d.exam_index_number,
        doe_name: d.doe_name,
        stream: d.stream,
        ict_grade: ictGrade,
        subjects: cleanSubjects,
        general_english_grade: d.general_english_grade,
        common_general_test: d.common_general_test,
        z_score: d.z_score,
        district_rank: d.district_rank,
        island_rank: d.island_rank,
        result_summary: summary,
        raw_result_paste: d.raw_result_paste,
        consent: d.consent,
      },
    });
    if (saveError) return { ok: false, error: friendlyDbError(saveError) };
    revalidate();
    return { ok: true, message: "Saved student record", data: { updatedAt: savedAt ?? nowIso } };
  }

  const { data: existing, error: readError } = await ctx.supabase
    .from("al_students")
    .select("campaign_id, consent_at")
    .eq("id", d.student_id)
    .maybeSingle();
  if (readError) return { ok: false, error: friendlyDbError(readError) };
  if (!existing) return { ok: false, error: "This student was not found. Refresh the page." };

  // Read campaign exam_year if NIC was edited so we classify it cleanly.
  let nicUpdate: { nic?: string; nic_status?: "valid" | "parent_nic" | "invalid" | "missing" } = {};
  if (d.nic !== undefined) {
    const { data: camp } = await ctx.supabase
      .from("al_campaigns")
      .select("exam_year")
      .eq("id", existing.campaign_id)
      .maybeSingle();
    const classified = classifyStudentNic(d.nic, camp?.exam_year ?? new Date().getFullYear());
    nicUpdate = { nic: classified.clean, nic_status: classified.status };
  }

  const hasResult =
    d.check_status === "found" ||
    Boolean(ictGrade) ||
    cleanSubjects.length > 0 ||
    d.z_score !== null ||
    Boolean(summary);

  // Results are kept only when the student agreed (the doenets.lk notice forbids keeping others' results).
  const consentAt = existing.consent_at ?? (d.consent ? nowIso : null);
  if (hasResult && !consentAt) {
    return { ok: false, error: "Tick that the student agreed to share this result before saving it." };
  }

  const updatePayload: TablesUpdate<"al_students"> = {
    ...nicUpdate,
    check_status: d.check_status,
    followup_notes: d.followup_notes,
    result_source: hasResult ? (d.result_source ?? "manual") : null,
    exam_index_number: d.exam_index_number,
    doe_name: d.doe_name,
    stream: d.stream,
    ict_grade: ictGrade,
    subjects: cleanSubjects,
    general_english_grade: d.general_english_grade,
    common_general_test: d.common_general_test,
    z_score: d.z_score,
    district_rank: d.district_rank,
    island_rank: d.island_rank,
    result_summary: summary,
    raw_result_paste: d.raw_result_paste,
    result_verified: d.result_verified,
    consent_at: consentAt,
    updated_at: nowIso,
  };

  if (d.assigned_to !== undefined) {
    updatePayload.assigned_to = d.assigned_to;
    updatePayload.assigned_at = d.assigned_to ? nowIso : null;
  }
  if (hasResult) {
    updatePayload.checked_by = ctx.profile.id;
    updatePayload.checked_at = nowIso;
  }
  if (d.check_status === "called" || d.check_status === "no_answer") {
    updatePayload.last_contacted_at = nowIso;
  }

  const { error } = await ctx.supabase.from("al_students").update(updatePayload).eq("id", d.student_id);
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidate();
  return { ok: true, message: "Saved student record", data: { updatedAt: nowIso } };
}

export async function saveAlMessageAction(input: AlMessageSaveInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alMessageSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase
    .from("al_campaigns")
    .update({ whatsapp_message: parsed.data.message, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.campaign_id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: parsed.data.message ? "Message saved" : "Back to the built-in message" };
}

/** Called when a member opens the WhatsApp message for a student. */
export async function markAlMessagedAction(studentId: string): Promise<ActionResult<{ messagedAt: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(studentId);
  if (!parsed.success) return { ok: false, error: "Invalid student id." };

  const messagedAt = new Date().toISOString();
  const { error } = await ctx.supabase
    .from("al_students")
    .update({ messaged_at: messagedAt, last_contacted_at: messagedAt, updated_at: messagedAt })
    .eq("id", parsed.data);
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: { messagedAt } };
}

export async function assignAlStudentsAction(
  input: AlAssignStudentsInput,
): Promise<ActionResult<{ count: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alAssignStudentsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_students_assign", {
    p_campaign_id: parsed.data.campaign_id,
    p_student_ids: parsed.data.student_ids,
    p_assignee: parsed.data.assignee,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  const count = Number(data ?? 0);
  revalidate();
  return {
    ok: true,
    message: parsed.data.assignee
      ? `Assigned ${count} student${count === 1 ? "" : "s"}`
      : `Unassigned ${count} student${count === 1 ? "" : "s"}`,
    data: { count },
  };
}

export async function checkAlStudentsAgainAction(input: AlCheckAgainInput): Promise<ActionResult<{ count: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alCheckAgainSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_students_check_again", {
    p_campaign_id: parsed.data.campaign_id,
    p_student_ids: parsed.data.student_ids,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  const count = Number(data ?? 0);
  revalidate();
  return {
    ok: true,
    message:
      count > 0
        ? `Sent ${count} result${count === 1 ? "" : "s"} back to be checked again`
        : "None of these students had a result to redo",
    data: { count },
  };
}

export async function undoCheckAlStudentsAgainAction(input: AlCheckAgainInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alCheckAgainSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_students_undo_check_again", {
    p_campaign_id: parsed.data.campaign_id,
    p_student_ids: parsed.data.student_ids,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  const { restored, skipped } = data as { restored: number; skipped: number };
  revalidate();
  if (restored === 0) return { ok: false, error: "Nothing was brought back. Newer work has been saved since" };
  return {
    ok: true,
    message:
      `Brought back ${restored} result${restored === 1 ? "" : "s"}` +
      (skipped > 0 ? `. ${skipped} left as ${skipped === 1 ? "it is" : "they are"}, with newer work saved` : ""),
  };
}

export async function autoDistributeAlStudentsAction(
  input: AlAutoDistributeInput,
): Promise<ActionResult<{ count: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alAutoDistributeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_students_auto_distribute", {
    p_campaign_id: parsed.data.campaign_id,
    p_member_ids: parsed.data.member_ids,
    p_preset: parsed.data.preset,
    p_only_unassigned: parsed.data.only_unassigned,
    p_only_valid_nic: parsed.data.only_valid_nic,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  const count = Number(data ?? 0);
  revalidate();
  return {
    ok: true,
    message:
      count > 0
        ? `Distributed ${count} student${count === 1 ? "" : "s"} evenly across ${parsed.data.member_ids.length} team member${parsed.data.member_ids.length === 1 ? "" : "s"}`
        : "No pending unassigned students matched that filter",
    data: { count },
  };
}

export async function claimNextAlStudentAction(
  input: AlClaimNextInput,
): Promise<ActionResult<{ studentId: string | null }>> {
  const ctx = await alActionContext();
  if (!ctx || ctx.role === "viewer") return { ok: false, error: NOT_ALLOWED };
  const parsed = alClaimNextSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_student_claim_next", {
    p_campaign_id: parsed.data.campaign_id,
    p_preset: parsed.data.preset,
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return {
    ok: true,
    message: data ? "Claimed next student for checking" : "All students in this queue are already checked or claimed!",
    data: { studentId: data ?? null },
  };
}

/** Members who can be added as helpers on this batch (A/L editors only). */
export async function listAlHelperCandidatesAction(
  campaignId: string,
): Promise<ActionResult<{ candidates: { id: string; fullName: string }[] }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = uuid.safeParse(campaignId);
  if (!parsed.success) return { ok: false, error: "Invalid batch." };
  const { data, error } = await ctx.supabase.rpc("al_helper_candidates", { p_campaign: parsed.data });
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: { candidates: (data ?? []).map((r) => ({ id: r.id, fullName: r.full_name })) } };
}

export async function addAlHelperAction(input: AlHelperInput): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alHelperSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("al_helper_add", {
    p_campaign: parsed.data.campaign_id,
    p_user: parsed.data.user_id,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  return { ok: true, message: "Helper added" };
}

/** Their unfinished students go back to the queue. */
export async function removeAlHelperAction(input: AlHelperInput): Promise<ActionResult<{ returned: number }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alHelperSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { data, error } = await ctx.supabase.rpc("al_helper_remove", {
    p_campaign: parsed.data.campaign_id,
    p_user: parsed.data.user_id,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidate();
  const returned = Number(data ?? 0);
  return {
    ok: true,
    message: returned > 0 ? `Helper removed. ${returned} unfinished students went back to the queue` : "Helper removed",
    data: { returned },
  };
}

export async function approveAlSubmissionAction(
  input: AlApproveSubmissionInput,
): Promise<ActionResult<{ studentId: string }>> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alApproveSubmissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { data, error } = await ctx.supabase.rpc("al_submission_approve", {
    p_submission_id: parsed.data.submission_id,
    p_target_student_id: parsed.data.target_student_id,
    p_create_if_unmatched: parsed.data.create_if_unmatched,
    p_note: parsed.data.note,
  });

  // Also after a refusal, which often means the screen is old.
  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Verified & saved result to student record", data: { studentId: data } };
}

export async function rejectAlSubmissionAction(
  input: AlRejectSubmissionInput,
): Promise<ActionResult> {
  const ctx = await editor();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alRejectSubmissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("al_submission_reject", {
    p_submission_id: parsed.data.submission_id,
    p_note: parsed.data.note,
  });

  revalidate();
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, message: "Submission marked as rejected" };
}

/**
 * Public (no-login) Server Action called from /al-results/[token].
 * Validates all fields via Zod and writes strictly through the SECURITY DEFINER
 * al_public_submit() RPC without exposing any internal student records.
 */
export async function submitPublicAlResultAction(
  input: AlPublicSubmissionInput,
): Promise<ActionResult<{ submissionId: string }>> {
  const parsed = alPublicSubmissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const d = parsed.data;
  const cleanSubjects = d.subjects
    .map((s) => ({ name: s.name.trim(), grade: s.grade.trim().toUpperCase() }))
    .filter((s) => s.name || s.grade);

  let ictGrade = d.ict_grade;
  if (!ictGrade) {
    const ictSub = cleanSubjects.find((s) => isIctSubjectName(s.name) && s.grade);
    if (ictSub && ["A", "B", "C", "S", "F", "AB", "W", "X"].includes(ictSub.grade)) {
      ictGrade = ictSub.grade as typeof ictGrade;
    }
  }

  const summary = d.result_summary.trim() || formatResultSummary(cleanSubjects);
  const phoneNorm = normalizeWaPhone(d.phone);
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("al_public_submit", {
    p_token: d.token,
    p_payload: {
      student_name: d.student_name,
      nic: d.nic,
      phone: d.phone,
      phone_norm: phoneNorm,
      email: d.email,
      school: d.school,
      district: d.district,
      exam_index_number: d.exam_index_number,
      stream: d.stream,
      ict_grade: ictGrade,
      subjects: cleanSubjects,
      general_english_grade: d.general_english_grade,
      common_general_test: d.common_general_test,
      z_score: d.z_score !== null ? String(d.z_score) : "",
      district_rank: d.district_rank !== null ? String(d.district_rank) : "",
      island_rank: d.island_rank !== null ? String(d.island_rank) : "",
      result_summary: summary,
      raw_result_paste: d.raw_result_paste,
      student_message: d.student_message,
      consent: d.consent,
    },
  });

  if (error) return { ok: false, error: friendlyDbError(error) };
  const row = Array.isArray(data) ? data[0] : null;
  return {
    ok: true,
    message: "Your A/L result has been submitted to the PA ICT team for verification!",
    data: { submissionId: row?.submission_id ?? "" },
  };
}

/** The workbook is made in the browser; this only writes who exported it, how many students, and if contacts were in it. */
export async function logAlExportAction(input: AlExportLogInput): Promise<ActionResult> {
  const ctx = await getActionContext({ page: "al_results", edit: input.contacts === true });
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = alExportLogSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const { error } = await ctx.supabase.rpc("al_results_log_export", {
    p_campaign_id: parsed.data.campaign_id,
    p_students: parsed.data.students,
    p_contacts: parsed.data.contacts,
  });
  return error ? { ok: false, error: friendlyDbError(error) } : { ok: true };
}
