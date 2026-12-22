import "server-only";

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallBoard, CallCard, CallHistoryRow, CallRow } from "@/lib/al-results/calls";
import { friendlyDbError } from "@/lib/core/action-result";
import type { AlCallsRequest } from "@/lib/core/validation";
import type { Database } from "@/lib/supabase/database.types";

type RowJson = { id: string | null; student?: string; kind: string; outcome: string | null; caller: string; started_at: string; call_back_at: string | null; note?: string };
type BoardJson = { now: string; calls: RowJson[]; holds: { student: string; by: string }[] };
type CardJson = {
  held_by: string | null;
  mobile: string;
  whatsapp: string;
  publish_ok: boolean | null;
  photo_received: boolean;
  history: RowJson[];
};

const toRow = (r: RowJson, studentId: string): CallRow => ({
  id: r.id,
  studentId,
  kind: r.kind as CallRow["kind"],
  outcome: r.outcome as CallRow["outcome"],
  caller: r.caller,
  startedAt: r.started_at,
  callBackAt: r.call_back_at,
});

// Our own rule, a value the table refuses, no permission. Trying again changes none of them.
const NEVER = ["P0001", "23514", "42501"];

/** Every call to one student, newest first, with its id. Only signed-in A/L people can read the table. */
async function readHistory(supabase: SupabaseClient<Database>, student: string, device: string) {
  const { data, error } = await supabase
    .from("al_calls")
    .select("id, device, kind, outcome, caller, note, started_at, call_back_at")
    .eq("student_id", student)
    .is("undone_at", null)
    .order("started_at", { ascending: false })
    .order("id", { ascending: true });
  const rows = data?.map((k): CallHistoryRow => ({
    ...toRow({ ...k, id: k.device === device ? k.id : null }, student),
    callId: k.id,
    note: k.note,
  }));
  return { rows: rows ?? [], error };
}

/**
 * Does one thing to a batch's calls and answers with the fresh list. `key` is the progress link's
 * token, or the batch id for signed-in people (`team`). The database checks either one every time.
 *
 * 400 means it can never be saved like this. Anything else is worth another try.
 */
export async function answerCalls(
  supabase: SupabaseClient<Database>,
  key: string,
  r: AlCallsRequest,
  team?: { canEdit: boolean },
): Promise<NextResponse> {
  const link = { p_token: key, p_device: r.device };
  const refuse = (error: { code?: string; message?: string }) =>
    NextResponse.json({ error: friendlyDbError(error) }, { status: NEVER.includes(error.code ?? "") ? 400 : 503 });

  let card: CallCard | undefined;
  let history: CallHistoryRow[] | undefined;
  if (r.op === "open" && team && !team.canEdit) {
    // Looking only: nobody is held and no numbers are read.
    const [past, agreed] = await Promise.all([
      readHistory(supabase, r.student, r.device),
      supabase.from("al_call_cards").select("publish_ok, photo_received").eq("student_id", r.student).maybeSingle(),
    ]);
    if (past.error) return refuse(past.error);
    if (agreed.error) return refuse(agreed.error);
    card = {
      heldBy: null,
      contact: { mobile: "", whatsapp: "" },
      publishOk: agreed.data?.publish_ok ?? null,
      photoReceived: agreed.data?.photo_received ?? false,
      history: past.rows,
    };
  } else if (r.op === "open") {
    const { data, error } = await supabase.rpc("al_call_open", { ...link, p_caller: r.caller, p_student: r.student });
    if (error) return refuse(error);
    const c = data as unknown as CardJson;
    card = {
      heldBy: c.held_by,
      contact: { mobile: c.mobile, whatsapp: c.whatsapp },
      publishOk: c.publish_ok,
      photoReceived: c.photo_received,
      history: c.history.map((h): CallHistoryRow => ({ ...toRow(h, r.student), note: h.note ?? "" })),
    };
    if (team) {
      // The same calls, with the ids an editor needs to fix one.
      const past = await readHistory(supabase, r.student, r.device);
      if (past.error) return refuse(past.error);
      card.history = past.rows;
    }
  } else if (r.op === "fix") {
    const { error } = await supabase.rpc("al_call_fix", {
      p_call: r.call,
      p_outcome: r.outcome,
      p_call_back_at: r.callBackAt,
      p_note: r.note,
      p_removed: r.removed,
    });
    if (error) return refuse(error);
    // The fix is saved. If only this read fails, the screen keeps the calls it has.
    const past = await readHistory(supabase, r.student, r.device);
    if (!past.error) history = past.rows;
  } else if (r.op === "release") {
    const { error } = await supabase.rpc("al_call_release", { ...link, p_student: r.student });
    if (error) return refuse(error);
  } else if (r.op === "details") {
    const { error } = await supabase.rpc("al_call_details", {
      ...link,
      p_caller: r.caller,
      p_student: r.student,
      p_publish_ok: r.publishOk,
      p_photo_received: r.photoReceived,
    });
    if (error) return refuse(error);
  } else if (r.op === "save") {
    const { error } = await supabase.rpc("al_call_save", {
      ...link,
      p_caller: r.caller,
      p_id: r.id,
      p_student: r.student,
      p_kind: r.kind,
      p_age_seconds: r.ageSeconds,
      p_outcome: r.outcome,
      p_call_back_at: r.callBackAt,
      p_note: r.note,
      p_undone: r.undone,
    });
    if (error) return refuse(error);
  }

  // Every answer carries the fresh list, so a save never needs a second request.
  const { data, error } = await supabase.rpc("al_calls_board", link);
  if (error) {
    // The save itself went through: say so, and let the next refresh bring the list.
    return r.op === "board" ? refuse(error) : NextResponse.json({ board: null, card, history });
  }
  if (!data) return NextResponse.json({ error: team ? "You can't open the calls of this batch" : "Calling is turned off for this link" }, { status: 400 });
  const b = data as unknown as BoardJson;
  const board: CallBoard = {
    now: b.now,
    rows: b.calls.map((c) => toRow(c, c.student!)),
    holds: b.holds.map((h) => ({ studentId: h.student, by: h.by })),
  };
  return NextResponse.json({ board, card, history });
}
