import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/supabase/database.types";
import { IDLE_PING_INTERVAL_MS, idleCookieOptions, isIdleExpired, LAST_ACTIVE_COOKIE, parseLastActive } from "@/lib/auth/idle-timeout";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/core/env";

// /api/hooks: called by the database with its own secret (no login cookie).
// /receipt: salary receipts opened from WhatsApp, behind a random code.
// /al-results: public A/L result self-submission form for students, behind a random code.
const PUBLIC_PATHS = ["/login", "/auth", "/api/hooks", "/receipt", "/al-results"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isPrefetch(request: NextRequest) {
  return (
    request.headers.has("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch" ||
    (request.headers.get("sec-purpose") ?? "").includes("prefetch")
  );
}

/** The Marks desk and the A/L calling list ask for news by themselves, so reading them must not count as someone being there. */
const isPoll = (request: NextRequest) =>
  request.method === "GET" && ["/api/marks/", "/api/al-results/calls/"].some((p) => request.nextUrl.pathname.startsWith(p));

/** Refreshes the Supabase session cookie, enforces the idle timeout, and guards private pages. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not run code between createServerClient and getClaims().
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;
  const now = Date.now();
  const lastActive = parseLastActive(request.cookies.get(LAST_ACTIVE_COOKIE)?.value);
  const idleExpired = signedIn && isIdleExpired(lastActive, now);
  const isApi = pathname.startsWith("/api/") && !pathname.startsWith("/api/hooks");
  const isServerAction = request.method === "POST" && request.headers.has("next-action");
  const isSignOut = pathname === "/auth/signout" || pathname.startsWith("/auth/signout/");
  const isConfirm = pathname === "/auth/confirm" || pathname.startsWith("/auth/confirm/");
  // Public token pages need no login, so an idle session mustn't sign the visitor out before they see them.
  const isReceipt = pathname === "/receipt" || pathname.startsWith("/receipt/");
  const isAlPublicForm = pathname === "/al-results" || pathname.startsWith("/al-results/");

  const redirectTo = (path: string, search?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = search ?? "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (idleExpired && !isSignOut && !isConfirm && !isReceipt && !isAlPublicForm) {
    if (isApi) {
      return NextResponse.json({ ok: false, error: "Session timed out due to inactivity." }, { status: 401 });
    }
    // Server Action POSTs expect an RSC payload (not an HTML redirect); let them reach
    // the action so getActionContext / auth actions return a structured ActionResult.
    if (!isServerAction) {
      return redirectTo("/auth/signout", "?reason=idle");
    }
  }

  if (!signedIn && !isPublic(pathname)) {
    if (isApi) {
      return NextResponse.json({ ok: false, error: "You are not signed in." }, { status: 401 });
    }
    if (!isServerAction) {
      return redirectTo("/login");
    }
  }
  if (signedIn && pathname === "/login" && !request.nextUrl.searchParams.has("error")) {
    return redirectTo("/");
  }

  // Next re-renders the whole page after any action that sets a cookie, and Prepare post already refreshes itself
  // after a save. There, an action rewrites the cookie only once it is a ping interval old.
  // shortcut: this page only, because other screens may rely on that extra render. Check each one before widening.
  const isQuietAction =
    isServerAction && pathname === "/admin/post" && lastActive !== null && now - lastActive < IDLE_PING_INTERVAL_MS;

  if (
    signedIn &&
    !idleExpired &&
    !isSignOut &&
    !isConfirm &&
    !isQuietAction &&
    (lastActive === null || !(isPrefetch(request) || isPoll(request)))
  ) {
    const options = idleCookieOptions();
    request.cookies.set(LAST_ACTIVE_COOKIE, String(now));
    response.cookies.set(LAST_ACTIVE_COOKIE, String(now), options);
  }

  return response;
}
