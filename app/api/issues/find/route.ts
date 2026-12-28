import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sameSite } from "@/lib/core/same-site";
import { issuesContext } from "@/lib/issues/access";

const body = z.object({ q: z.string().max(80) });

/**
 * Known students and issues that match a name, number, student ID or ticket, for a new issue.
 * A POST, so names and phone numbers never land in address logs.
 */
export async function POST(request: NextRequest) {
  if (!sameSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const ctx = await issuesContext();
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Not found" }, { status: 400 });
  const { data, error } = await ctx.supabase.rpc("student_issues_find", { p_q: parsed.data.q });
  if (error) return NextResponse.json({ error: "Not found" }, { status: 503 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
