import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_PING_INTERVAL_MS, LAST_ACTIVE_COOKIE, SERVER_IDLE_TIMEOUT_MS } from "@/lib/auth/idle-timeout";

const mockClaims = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getClaims: mockClaims,
    },
  }),
}));

vi.mock("@/lib/core/env", () => ({
  getSupabaseUrl: () => "https://example.supabase.co",
  getSupabaseAnonKey: () => "anon-key",
}));

import { updateSession } from "@/lib/supabase/proxy";

function makeRequest(
  path: string,
  opts: { method?: string; headers?: Record<string, string>; cookies?: Record<string, string> } = {},
) {
  const url = `https://app.example${path}`;
  const req = new NextRequest(url, {
    method: opts.method ?? "GET",
    headers: opts.headers,
  });
  for (const [k, v] of Object.entries(opts.cookies ?? {})) {
    req.cookies.set(k, v);
  }
  return req;
}

describe("updateSession", () => {
  beforeEach(() => {
    mockClaims.mockReset();
  });

  it("redirects signed-in visitors away from /login when there is no error param", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const res = await updateSession(makeRequest("/login"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");
  });

  it("preserves /login?error=link for signed-in visitors so link errors are shown", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const res = await updateSession(makeRequest("/login?error=link"));
    expect(res.status).toBe(200);
  });

  it("redirects normal idle-expired page requests to /auth/signout?reason=idle", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const expiredTs = String(Date.now() - SERVER_IDLE_TIMEOUT_MS - 1000);
    const res = await updateSession(
      makeRequest("/login/two-step", { cookies: { [LAST_ACTIVE_COOKIE]: expiredTs } }),
    );
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/auth/signout");
    expect(loc.search).toBe("?reason=idle");
  });

  it("lets idle-expired Server Action POSTs reach the action without refreshing the activity cookie", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const expiredTs = String(Date.now() - SERVER_IDLE_TIMEOUT_MS - 1000);
    const res = await updateSession(
      makeRequest("/login/two-step", {
        method: "POST",
        headers: { "next-action": "abc123" },
        cookies: { [LAST_ACTIVE_COOKIE]: expiredTs },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
  });

  it("does not count the Marks desk asking for news as activity, but counts saving a mark", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const cookies = { [LAST_ACTIVE_COOKIE]: String(Date.now() - 1000) };
    const poll = await updateSession(makeRequest("/api/marks/changes?exam=x", { cookies }));
    expect(poll.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
    const reread = await updateSession(makeRequest("/api/marks/desk?exam=x", { cookies }));
    expect(reread.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
    const save = await updateSession(makeRequest("/api/marks/save", { method: "POST", cookies }));
    expect(save.cookies.get(LAST_ACTIVE_COOKIE)).toBeDefined();
  });

  it("does not count the A/L calling list refreshing as activity, but counts saving a call", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const cookies = { [LAST_ACTIVE_COOKIE]: String(Date.now() - 1000) };
    const poll = await updateSession(makeRequest("/api/al-results/calls/x", { cookies }));
    expect(poll.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
    const save = await updateSession(makeRequest("/api/al-results/calls/x", { method: "POST", cookies }));
    expect(save.cookies.get(LAST_ACTIVE_COOKIE)).toBeDefined();
  });

  it("keeps the activity cookie as it is for a Prepare post action, so the page is not rendered twice", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const action = (path: string, age: number | null) =>
      updateSession(
        makeRequest(path, {
          method: "POST",
          headers: { "next-action": "abc123" },
          cookies: age === null ? {} : { [LAST_ACTIVE_COOKIE]: String(Date.now() - age) },
        }),
      );
    expect((await action("/admin/post", 10_000)).cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
    // An old or missing cookie is still written, so working on this page never logs anyone out.
    expect((await action("/admin/post", IDLE_PING_INTERVAL_MS)).cookies.get(LAST_ACTIVE_COOKIE)).toBeDefined();
    expect((await action("/admin/post", null)).cookies.get(LAST_ACTIVE_COOKIE)).toBeDefined();
    // Packing rounds rely on the extra render, so they are left alone.
    expect((await action("/admin/post/some-round", 10_000)).cookies.get(LAST_ACTIVE_COOKIE)).toBeDefined();
  });

  it("does not refresh the activity cookie on Next.js 16 prefetch variants", async () => {
    mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    const freshTs = String(Date.now() - 10_000);
    const r1 = await updateSession(
      makeRequest("/dashboard", {
        headers: { "next-router-prefetch": "2" },
        cookies: { [LAST_ACTIVE_COOKIE]: freshTs },
      }),
    );
    expect(r1.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();

    const r2 = await updateSession(
      makeRequest("/dashboard", {
        headers: { "sec-purpose": "prefetch" },
        cookies: { [LAST_ACTIVE_COOKIE]: freshTs },
      }),
    );
    expect(r2.cookies.get(LAST_ACTIVE_COOKIE)).toBeUndefined();
  });
  describe("public receipt page", () => {
    const path = "/receipt/3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
    const expired = () => String(Date.now() - SERVER_IDLE_TIMEOUT_MS - 1000);

    it("signed-out visitor sees /receipt", async () => {
      mockClaims.mockResolvedValue({ data: { claims: null } });
      const res = await updateSession(makeRequest(path));
      expect(res.status).toBe(200);
    });

    it("idle-expired visitor still sees /receipt", async () => {
      mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
      const res = await updateSession(makeRequest(path, { cookies: { [LAST_ACTIVE_COOKIE]: expired() } }));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    });

    it("the receipt image is public too", async () => {
      mockClaims.mockResolvedValue({ data: { claims: null } });
      const res = await updateSession(makeRequest(`${path}/image`));
      expect(res.status).toBe(200);
    });

    it("recording a receipt as sent is not public", async () => {
      mockClaims.mockResolvedValue({ data: { claims: null } });
      const res = await updateSession(makeRequest("/api/receipts/sent", { method: "POST" }));
      expect(res.status).not.toBe(200);
    });

    it("idle-expired visitor is still signed out elsewhere", async () => {
      mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
      const res = await updateSession(makeRequest("/dashboard", { cookies: { [LAST_ACTIVE_COOKIE]: expired() } }));
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/auth/signout");
    });
  });

  describe("public A/L results submission page", () => {
    const path = "/al-results/3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
    const expired = () => String(Date.now() - SERVER_IDLE_TIMEOUT_MS - 1000);

    it("signed-out student sees /al-results/[token]", async () => {
      mockClaims.mockResolvedValue({ data: { claims: null } });
      const res = await updateSession(makeRequest(path));
      expect(res.status).toBe(200);
    });

    it("idle-expired visitor still sees /al-results/[token]", async () => {
      mockClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
      const res = await updateSession(makeRequest(path, { cookies: { [LAST_ACTIVE_COOKIE]: expired() } }));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    });

    it("admin A/L results workspace is NOT public", async () => {
      mockClaims.mockResolvedValue({ data: { claims: null } });
      const res = await updateSession(makeRequest("/admin/al-results"));
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    });
  });
});
