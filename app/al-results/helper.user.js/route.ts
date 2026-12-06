import { buildHelperScript } from "@/lib/al-results/doenets-helper-script";

// The doenets.lk helper members install in Tampermonkey. Public: it holds no data or secrets,
// and Tampermonkey fetches it again to check for updates.
export function GET(request: Request) {
  return new Response(buildHelperScript(new URL(request.url).origin), {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
