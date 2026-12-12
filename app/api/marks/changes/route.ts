import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { uuid } from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";

const query = z.object({ exam: uuid, since: z.iso.datetime({ offset: true }) });

/** What changed on an exam since the last look. The open desk asks every 15 seconds. */
export async function GET(request: NextRequest) {
  const ctx = await deskContext("view");
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Not found" }, { status: 400 });

  const { data, error } = await ctx.supabase.rpc("mark_changes", { p_exam: parsed.data.exam, p_since: parsed.data.since });
  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 503 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
