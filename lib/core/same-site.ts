import type { NextRequest } from "next/server";

/** The Origin's host must be the host the request was sent to (as Next's own server-action
 * check does), so it works on Vercel, on a LAN address and behind a proxy alike. */
export function sameSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))?.split(",")[0].trim();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
