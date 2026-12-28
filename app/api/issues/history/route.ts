import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { uuid } from "@/lib/core/validation";
import { issuesContext } from "@/lib/issues/access";
import { getIssueHistory } from "@/lib/issues/queries";

const query = z.object({ person: uuid.optional(), skip: z.coerce.number().int().min(0).max(100_000).default(0) });

/** What people did, newest first, a page at a time. */
export async function GET(request: NextRequest) {
  const ctx = await issuesContext();
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Not found" }, { status: 400 });
  const rows = await getIssueHistory(ctx.supabase, parsed.data.person ?? null, parsed.data.skip);
  if (!rows) return NextResponse.json({ error: "Not found" }, { status: 503 });
  return NextResponse.json(rows, { headers: { "cache-control": "no-store" } });
}
