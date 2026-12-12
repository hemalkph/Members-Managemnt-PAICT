import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getActionContext } from "@/lib/auth";
import { friendlyDbError } from "@/lib/core/action-result";
import { sameSite } from "@/lib/core/same-site";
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
