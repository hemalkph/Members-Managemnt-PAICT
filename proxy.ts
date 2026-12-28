import { NextResponse, type NextRequest } from "next/server";
import { studentAnswer } from "@/lib/help/address";
import { updateSession } from "@/lib/supabase/proxy";

/** Images, the barcode reader (.wasm), the service worker and the app manifest need no login. */
const FILE = /^\/(sw\.js|manifest\.webmanifest)|\.(svg|png|jpg|jpeg|gif|webp|ico|wasm)$/;

export async function proxy(request: NextRequest) {
  return studentAnswer(request) ?? (FILE.test(request.nextUrl.pathname) ? NextResponse.next() : updateSession(request));
}

export const config = {
  // Files come here too, because the students' address must not serve the team's.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
