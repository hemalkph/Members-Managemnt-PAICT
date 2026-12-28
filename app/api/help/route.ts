import { NextResponse, type NextRequest } from "next/server";
import { helpReportSchema } from "@/lib/core/validation";
import { sendReport } from "@/lib/help/server";
import type { HelpAnswer } from "@/lib/help/types";
import { hasServiceRoleKey } from "@/lib/supabase/admin";

const MAX_PHOTO = 1_500_000;
const answer = (body: HelpAnswer, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** A student's report. proxy.ts lets this through only on the students' address. */
export async function POST(request: NextRequest) {
  if (!hasServiceRoleKey()) return answer({ stop: "closed" });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO + 100_000) return answer({ stop: "check" }, 413);
  try {
    const form = await request.formData();
    const report = helpReportSchema.safeParse(JSON.parse(String(form.get("report"))));
    if (!report.success) return answer({ stop: "check" }, 400);
    const file = form.get("photo");
    const photo = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null;
    // The page makes every photo a JPEG, so anything else did not come from the page.
    if (photo && (photo.length > MAX_PHOTO || photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff)) return answer({ stop: "check" }, 400);
    // Vercel writes this header itself, so a sender cannot choose it.
    const address = request.headers.get("x-real-ip") ?? "unknown";
    return answer(await sendReport(report.data, photo, address));
  } catch {
    return answer({ stop: "failed" }, 400);
  }
}
