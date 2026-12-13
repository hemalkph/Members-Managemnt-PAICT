"use server";

import { revalidatePath } from "next/cache";
import { NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { answerSheetSchema, firstError, onlineCheckSchema, uuid } from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";
import { OnlineError, readAnswerSheet } from "@/lib/marks/online-fetch";
import { parseAnswerSheet, type AnswerRow } from "@/lib/marks/online-sheet";
import { getAnswerSheets } from "@/lib/marks/queries";
import type { AnswerSheet } from "@/lib/marks/types";
import type { Json } from "@/lib/supabase/database.types";

type Found = { id: string; name: string; no: string | null };
export type OnlineVerdict = "added" | "attached" | "same" | "other_hall";
export type OnlineReason = "name_differs" | "unknown_id" | "no_id" | "no_file";
export type OnlineCheck = {
  paperId: string;
  part: string;
  added: number;
  rows: { row: number; verdict: OnlineVerdict; count: number; student: Found; sheet: AnswerRow }[];
  look: { row: number; reason: OnlineReason; suggest: Found | null; sheet: AnswerRow }[];
};

/** Keep or clear the online sheet link of an MCQ or SE & Essay paper. */
export async function setAnswerSheetAction(input: { paperId: string; url: string }): Promise<ActionResult> {
  const ctx = await deskContext("operate");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = answerSheetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { error } = await ctx.supabase.rpc("mark_answer_sheet_set", { p_paper: parsed.data.paperId, p_url: parsed.data.url });
  if (error) return { ok: false, error: friendlyDbError(error) };
  revalidatePath(`/papers/${parsed.data.paperId}`);
  return { ok: true, data: undefined };
}

/** Read a paper's online sheet and match it. With save, sure rows and an Operator's picks go onto the exam. */
export async function checkOnlineSheetAction(input: {
  paperId: string;
  save: boolean;
  picks?: { row: number; student: string }[];
}): Promise<ActionResult<OnlineCheck>> {
  const ctx = await deskContext("enter");
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = onlineCheckSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { paperId, save, picks } = parsed.data;

  const { data: paper } = await ctx.supabase.from("papers").select("exam_id").eq("id", paperId).maybeSingle();
  const sheet = paper?.exam_id ? (await getAnswerSheets(ctx.supabase, paper.exam_id)).find((s) => s.paperId === paperId) : undefined;
  if (!sheet?.url) return { ok: false, error: "This paper has no online sheet yet." };

  let rows: AnswerRow[];
  try {
    const read = parseAnswerSheet(await readAnswerSheet(sheet.url));
    if (read.missing.length > 0) return { ok: false, error: `This sheet has no ${read.missing.join(", ")} column.` };
    rows = read.rows;
  } catch (err) {
    return { ok: false, error: err instanceof OnlineError ? err.message : "The sheet could not be read. Please try again." };
  }

  const picked = new Map(picks.map((p) => [p.row, p.student]));
  const send = rows.map((r) => ({ row: r.row, no: r.no, name: r.name, email: r.email, file: r.file, sent: r.sent, student: picked.get(r.row) ?? null }));
  const { data, error } = await ctx.supabase.rpc("mark_online_bring_in", { p_paper: paperId, p_rows: send as Json, p_save: save });
  if (error) return { ok: false, error: friendlyDbError(error) };

  const out = data as { part: string; added: number; rows: Omit<OnlineCheck["rows"][number], "sheet">[]; look: Omit<OnlineCheck["look"][number], "sheet">[] };
  const byRow = new Map(rows.map((r) => [r.row, r]));
  return {
    ok: true,
    data: {
      paperId,
      part: out.part,
      added: out.added,
      rows: out.rows.map((r) => ({ ...r, sheet: byRow.get(r.row)! })),
      look: out.look.map((r) => ({ ...r, sheet: byRow.get(r.row)! })),
    },
  };
}

const AUTO_GAP_MS = 5 * 60_000;

/** On opening the desk: check every online sheet of the exam not checked in the last 5 minutes, adding sure rows only. */
export async function autoCheckOnlineAction(examId: string): Promise<ActionResult<{ added: number; checked: number }>> {
  const ctx = await deskContext("enter");
  if (!ctx || !uuid.safeParse(examId).success) return { ok: false, error: NOT_ALLOWED };
  const due = (await getAnswerSheets(ctx.supabase, examId)).filter(
    (s: AnswerSheet) => s.url && (!s.checkedAt || Date.now() - Date.parse(s.checkedAt) > AUTO_GAP_MS),
  );
  let added = 0;
  let checked = 0;
  for (const s of due) {
    const res = await checkOnlineSheetAction({ paperId: s.paperId, save: true });
    if (!res.ok) continue;
    added += res.data?.added ?? 0;
    checked += 1;
  }
  return { ok: true, data: { added, checked } };
}
