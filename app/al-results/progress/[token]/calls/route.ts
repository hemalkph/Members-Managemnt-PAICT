import { NextResponse, type NextRequest } from "next/server";
import type { CallBoard, CallCard, CallHistoryRow, CallRow } from "@/lib/al-results/calls";
import { friendlyDbError } from "@/lib/core/action-result";
import { sameSite } from "@/lib/core/same-site";
import { alCallsRequestSchema, firstError, uuid } from "@/lib/core/validation";
import { createClient } from "@/lib/supabase/server";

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

/**
 * The calling list for whoever holds the progress link. No login: the database checks the link and
 * both switches on every call. A route, not a server action, so a tap on Call can still be sent
 * while the phone app comes up (fetch keepalive), and a slow refresh never holds up a save.
 *
 * 400 means it can never be saved like this. Anything else is worth another try.
 */
export async function POST(request: NextRequest, { params }: RouteContext<"/al-results/progress/[token]/calls">) {
  if (!sameSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const token = uuid.safeParse((await params).token);
  if (!token.success) return NextResponse.json({ error: "This link has changed" }, { status: 400 });
  const parsed = alCallsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });

  const supabase = await createClient();
  const r = parsed.data;
  const link = { p_token: token.data, p_device: r.device };
  // P0001 is our own rule, 23514 a value the table refuses. Trying again changes neither.
  const refuse = (error: { code?: string; message?: string }) =>
    NextResponse.json({ error: friendlyDbError(error) }, { status: error.code === "P0001" || error.code === "23514" ? 400 : 503 });

  let card: CallCard | undefined;
  if (r.op === "open") {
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
    return r.op === "board" ? refuse(error) : NextResponse.json({ board: null, card });
  }
  if (!data) return NextResponse.json({ error: "Calling is turned off for this link" }, { status: 400 });
  const b = data as unknown as BoardJson;
  const board: CallBoard = {
    now: b.now,
    rows: b.calls.map((c) => toRow(c, c.student!)),
    holds: b.holds.map((h) => ({ studentId: h.student, by: h.by })),
  };
  return NextResponse.json({ board, card });
}
