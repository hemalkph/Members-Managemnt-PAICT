import { NextResponse, type NextRequest } from "next/server";
import { friendlyDbError } from "@/lib/core/action-result";
import { sameSite } from "@/lib/core/same-site";
import { firstError, marksSaveSchema } from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";
import type { SaveResult } from "@/lib/marks/types";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Saves up to 200 marks, with an answer for each.
 * A route, not a server action: the browser runs server actions one after another, so on a weak
 * connection one slow action would hold up every mark typed after it.
 *
 * 400 means these marks can never be saved like this. Anything else is worth another try.
 */
export async function POST(request: NextRequest) {
  if (!sameSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const ctx = await deskContext("enter");
  if (!ctx) return NextResponse.json({ error: "Sign in again to send your marks" }, { status: 401 });

  const parsed = marksSaveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });

  const { data, error } = await ctx.supabase.rpc("mark_save", {
    p_exam: parsed.data.examId,
    p_rows: parsed.data.edits.map((e) => ({
      student_id: e.studentId,
      part_id: e.partId,
      status: e.status,
      marks: e.marks,
      version: e.version,
      centre_id: e.centreId,
    })) as Json,
  });
  // P0001 is our own rule, such as an exam that was never opened. Trying again changes nothing.
  if (error) return NextResponse.json({ error: friendlyDbError(error) }, { status: error.code === "P0001" ? 400 : 503 });
  const results: SaveResult[] = data.map((r) => ({
    studentId: r.student_id,
    partId: r.part_id,
    sheetId: r.sheet_id,
    status: r.status as SaveResult["status"],
    marks: r.marks,
    version: r.version,
    result: r.result as SaveResult["result"],
    reason: r.reason,
    byName: r.by_name,
  }));
  return NextResponse.json({ results });
}
