import { NextResponse, type NextRequest } from "next/server";
import { helpAnswerSchema, uuid } from "@/lib/core/validation";
import { answerTicket } from "@/lib/help/server";

/** Stars, or "it is still wrong", from the holder of a ticket's link. */
export async function POST(request: NextRequest, { params }: RouteContext<"/api/help/[link]">) {
  const link = uuid.safeParse((await params).link);
  const body = helpAnswerSchema.safeParse(await request.json().catch(() => null));
  if (!link.success || !body.success) return NextResponse.json({ ok: false }, { status: 400 });
  const ok = await answerTicket(link.data, body.data).catch(() => null);
  return NextResponse.json({ ok: ok === true }, { status: ok === null ? 500 : 200 });
}
