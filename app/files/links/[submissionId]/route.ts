import { NextResponse, type NextRequest } from "next/server";
import { getActionContext } from "@/lib/auth";
import { ATTACHMENTS_BUCKET } from "@/lib/core/storage";
import { uuid } from "@/lib/core/validation";
import { previewKind } from "@/lib/review/preview";

const SIGNED_SECONDS = 60;

/**
 * Preview links for every file of one submission, in one request: one access check,
 * one query (RLS decides who may read it) and one signing call. The browser may reuse
 * the answer for 50 seconds, so stepping back to an item asks the server for nothing.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/files/links/[submissionId]">) {
  const { submissionId } = await params;
  if (!uuid.safeParse(submissionId).success) return new NextResponse("Not found", { status: 404 });

  const ctx = await getActionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again" }, { status: 401 });

  const { data: rows, error } = await ctx.supabase
    .from("submission_attachments")
    .select("id, storage_path, file_name")
    .eq("submission_id", submissionId);
  if (error) return NextResponse.json({ error: "Files not available" }, { status: 500 });

  const expiresAt = Date.now() + SIGNED_SECONDS * 1000;
  let files: { id: string; url: string; kind: ReturnType<typeof previewKind> }[] = [];
  if (rows && rows.length > 0) {
    const { data: signed } = await ctx.supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrls(
        rows.map((r) => r.storage_path),
        SIGNED_SECONDS,
      );
    const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    files = rows.flatMap((r) => {
      const url = byPath.get(r.storage_path);
      return url ? [{ id: r.id, url, kind: previewKind(r.file_name) }] : [];
    });
  }

  const response = NextResponse.json({ files, expiresAt });
  response.headers.set("Cache-Control", "private, max-age=50");
  return response;
}
