import { NextResponse, type NextRequest } from "next/server";
import { uuid } from "@/lib/core/validation";
import { deskContext, deskRights } from "@/lib/marks/access";
import { fetchAnswerFile } from "@/lib/marks/online-fetch";
import { marksIn } from "@/lib/marks/types";

/**
 * A student's online answer, fetched with the app's Google account so markers
 * need no Google access of their own. Only for people who may mark that student's hall.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/marks/answer/[sheet]/[part]">) {
  const { sheet, part } = await params;
  if (!uuid.safeParse(sheet).success || !uuid.safeParse(part).success) return new NextResponse("Not found", { status: 404 });
  const ctx = await deskContext("view");
  if (!ctx) return new NextResponse("Not allowed", { status: 403 });

  const { data: answer } = await ctx.supabase
    .from("mark_answers")
    .select("file_id, mark_sheets!inner(centre_id)")
    .eq("sheet_id", sheet)
    .eq("part_id", part)
    .maybeSingle();
  if (!answer) return new NextResponse("Not found", { status: 404 });

  if (!deskRights(ctx.profile).operator) {
    const { data: halls } = await ctx.supabase.rpc("mark_marker_halls");
    const mine = halls?.find((h) => h.user_id === ctx.profile.id)?.halls ?? [];
    if (!marksIn(mine, answer.mark_sheets.centre_id)) return new NextResponse("Not allowed", { status: 403 });
  }

  const file = await fetchAnswerFile(answer.file_id).catch(() => null);
  const drive = `https://drive.google.com/file/d/${answer.file_id}/view`;
  // Opened as a page (?open): Google Drive itself, for someone who has access there.
  if (!file) return request.nextUrl.searchParams.has("open") ? NextResponse.redirect(drive) : NextResponse.json({ drive }, { status: 404 });
  return new NextResponse(file.body, {
    headers: {
      "content-type": file.type,
      ...(file.size ? { "content-length": String(file.size) } : {}),
      "content-disposition": "inline",
      "cache-control": "private, max-age=600",
      "x-content-type-options": "nosniff",
    },
  });
}
