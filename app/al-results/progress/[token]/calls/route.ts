import { NextResponse, type NextRequest } from "next/server";
import { answerCalls } from "@/lib/al-results/calls-server";
import { sameSite } from "@/lib/core/same-site";
import { alCallsRequestSchema, firstError, uuid } from "@/lib/core/validation";
import { createClient } from "@/lib/supabase/server";

/**
 * The calling list for whoever holds the progress link. No login: the database checks the link and
 * both switches on every call. A route, not a server action, so a tap on Call can still be sent
 * while the phone app comes up (fetch keepalive), and a slow refresh never holds up a save.
 */
export async function POST(request: NextRequest, { params }: RouteContext<"/al-results/progress/[token]/calls">) {
  if (!sameSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const token = uuid.safeParse((await params).token);
  if (!token.success) return NextResponse.json({ error: "This link has changed" }, { status: 400 });
  const parsed = alCallsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
  // Fixing other people's calls is for signed-in editors, inside A/L Results.
  if (parsed.data.op === "fix") return NextResponse.json({ error: "Not allowed" }, { status: 400 });

  return answerCalls(await createClient(), token.data, parsed.data);
}
