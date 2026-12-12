import { NextResponse, type NextRequest } from "next/server";
import { uuid } from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";
import { getDesk, getDeskExams } from "@/lib/marks/queries";

/** The whole list of one exam again, after students were added, taken off or merged. */
export async function GET(request: NextRequest) {
  const ctx = await deskContext("view");
  if (!ctx) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const id = uuid.safeParse(request.nextUrl.searchParams.get("exam"));
  try {
    const exam = id.success ? (await getDeskExams(ctx.supabase, false)).find((e) => e.id === id.data) : undefined;
    const desk = exam ? await getDesk(ctx.supabase, exam) : null;
    if (!desk) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(desk, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The list could not be read" }, { status: 503 });
  }
}
