import { NextResponse } from "next/server";
import { uuid } from "@/lib/core/validation";
import { issuesContext } from "@/lib/issues/access";
import { getIssue } from "@/lib/issues/queries";

/** One issue with everything people did on it and what we know about the student. */
export async function GET(_request: Request, { params }: RouteContext<"/api/issues/one/[id]">) {
  const ctx = await issuesContext();
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const id = uuid.safeParse((await params).id);
  const detail = id.success ? await getIssue(ctx.supabase, id.data) : null;
  if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(detail, { headers: { "cache-control": "no-store" } });
}
