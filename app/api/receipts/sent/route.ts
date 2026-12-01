import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getActionContext } from "@/lib/auth";
import { friendlyDbError } from "@/lib/core/action-result";
import { uuid } from "@/lib/core/validation";

/**
 * Records that a main admin opened WhatsApp with a member's receipt.
 * A route, not a server action: the Payments page sends it with `keepalive`, so it
 * still arrives when opening WhatsApp puts the browser in the background.
 */
export async function POST(request: NextRequest) {
  if (!sameSite(request)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  const ctx = await getActionContext({ mainAdmin: true });
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const id = uuid.safeParse(
    await request
      .json()
      .then((body: { id?: unknown }) => body?.id)
      .catch(() => null),
  );
  if (!id.success) return NextResponse.json({ error: "Choose a payslip." }, { status: 400 });

  const { data, error } = await ctx.supabase.rpc("mark_receipt_sent", { p_id: id.data });
  if (error) return NextResponse.json({ error: friendlyDbError(error) }, { status: 400 });

  revalidatePath("/admin/payments");
  return NextResponse.json({ sentAt: data });
}

/** The Origin's host must be the host the request was sent to (as Next's own server-action
 * check does), so it works on Vercel, on a LAN address and behind a proxy alike. */
function sameSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))?.split(",")[0].trim();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
