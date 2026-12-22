import { NextResponse, type NextRequest } from "next/server";
import { alActionContext } from "@/lib/al-results/access";
import { answerCalls } from "@/lib/al-results/calls-server";
import { NOT_ALLOWED } from "@/lib/auth";
import { sameSite } from "@/lib/core/same-site";
import { alCallsRequestSchema, firstError, uuid } from "@/lib/core/validation";

type Context = RouteContext<"/api/al-results/calls/[campaign]">;

/** The signed-in person and the batch they asked for, or the answer that turns them away. */
async function enter(params: Context["params"]) {
  const ctx = await alActionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again to go on with the calls" }, { status: 401 });
  if (ctx.role === "helper") return NextResponse.json({ error: NOT_ALLOWED }, { status: 400 });
  const campaign = uuid.safeParse((await params).campaign);
  if (!campaign.success) return NextResponse.json({ error: "Batch not found" }, { status: 400 });
  return { ...ctx, campaign: campaign.data, canEdit: ctx.role === "manager" };
}

/** The list again. A GET, which the proxy doesn't count as someone being there (lib/supabase/proxy.ts). */
export async function GET(request: NextRequest, { params }: Context) {
  const who = await enter(params);
  if (who instanceof NextResponse) return who;
  const device = uuid.safeParse(request.headers.get("x-calls-device"));
  if (!device.success) return NextResponse.json({ error: "Refresh the page" }, { status: 400 });
  return answerCalls(who.supabase, who.campaign, { op: "board", device: device.data }, who);
}

/** Calls made inside A/L Results. Saved under the signed-in person's own name, whatever was sent. */
export async function POST(request: NextRequest, { params }: Context) {
  if (!sameSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const who = await enter(params);
  if (who instanceof NextResponse) return who;
  const name = who.profile.full_name.trim();
  const body = await request.json().catch(() => null);
  const parsed = alCallsRequestSchema.safeParse({
    ...body,
    caller: (name.length >= 2 ? name : who.profile.email).slice(0, 60),
  });
  if (!parsed.success) return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
  // Viewers may look at a student's calls, nothing more.
  if (!who.canEdit && parsed.data.op !== "open") return NextResponse.json({ error: NOT_ALLOWED }, { status: 400 });
  return answerCalls(who.supabase, who.campaign, parsed.data, who);
}
