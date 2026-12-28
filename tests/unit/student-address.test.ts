import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/proxy", () => ({ updateSession: session }));

import { studentHost, studentUrl } from "@/lib/help/address";
import { proxy } from "@/proxy";

const LINK = "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
const TEAM = "team.example";
const STUDENT = "help.example";
const go = (host: string, path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  proxy(new NextRequest(`https://${host}${path}`, { ...init, headers: { host, ...init.headers } }));

beforeEach(() => {
  session.mockReset().mockResolvedValue(new Response("the team's app"));
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", `https://${TEAM}`);
  vi.stubEnv("STUDENT_HOST", STUDENT);
});
afterEach(() => vi.unstubAllEnvs());

describe("the students' address", () => {
  test("opens the form and one ticket", async () => {
    expect((await go(STUDENT, "/")).headers.get("x-middleware-rewrite")).toBe(`https://${STUDENT}/help`);
    expect((await go(STUDENT, `/${LINK}`)).headers.get("x-middleware-rewrite")).toBe(`https://${STUDENT}/help/${LINK}`);
    for (const path of ["/api/help", `/api/help/${LINK}`]) expect((await go(STUDENT, path, { method: "POST" })).status).toBe(200);
    expect((await go(STUDENT, "/logo.png")).status).toBe(200);
  });

  test.each([
    "/login", "/admin", "/admin/issues", "/dashboard", "/auth/confirm", "/receipt/x", `/al-results/${LINK}`, "/api/issues/find", "/api/hooks/push",
    "/manifest.webmanifest", "/sw.js", "/icon-512.png", "/admin/x.png", "/help", `/help/${LINK}`, `/${LINK}/more`, "/27MRISS-00190", "//login", "/%61dmin",
    "/_next/data/build/admin.json",
  ])("%s is not there, and the answer says nothing about the team", async (path) => {
    const res = await go(STUDENT, path);
    expect(res.status).toBe(404);
    expect(res.headers.get("location")).toBeNull();
    const body = await res.text();
    for (const word of [TEAM, "Team", "login", "PAICT"]) expect(body).not.toContain(word);
    expect(session).not.toHaveBeenCalled();
  });

  test("takes no server action and no other kind of request", async () => {
    for (const path of ["/", "/api/help", "/admin"]) expect((await go(STUDENT, path, { method: "POST", headers: { "next-action": "abc" } })).status).toBe(404);
    expect((await go(STUDENT, "/", { method: "POST" })).status).toBe(404);
    expect((await go(STUDENT, "/api/help")).status).toBe(404);
  });

  test("capital letters in the address are the same address", async () => {
    expect((await go(STUDENT, "/login", { headers: { host: "HELP.example" } })).status).toBe(404);
  });
});

describe("the team's address", () => {
  test("has no help pages, and everything else is as before", async () => {
    for (const path of ["/help", `/help/${LINK}`, "/api/help", `/api/help/${LINK}`]) expect((await go(TEAM, path)).status).toBe(404);
    expect(session).not.toHaveBeenCalled();
    for (const path of ["/", "/login", "/admin/issues", "/helper"]) await go(TEAM, path);
    expect(session).toHaveBeenCalledTimes(4);
    for (const path of ["/logo.png", "/sw.js", "/manifest.webmanifest", "/x/zxing.wasm"]) expect((await go(TEAM, path)).status).toBe(200);
    expect(session).toHaveBeenCalledTimes(4);
  });
});

describe("the setting", () => {
  test("can be pasted as a link", () => {
    vi.stubEnv("STUDENT_HOST", " https://Help.example/ ");
    expect(studentHost()).toBe("help.example");
    expect(studentUrl()).toBe("https://help.example");
    vi.stubEnv("STUDENT_HOST", "help.localhost:3017");
    expect(studentUrl()).toBe("http://help.localhost:3017");
  });

  test("missing, or the team's own address by mistake, keeps the form off and the team in", async () => {
    for (const value of ["", `https://${TEAM}/`]) {
      vi.stubEnv("STUDENT_HOST", value);
      expect(studentUrl()).toBeNull();
      session.mockClear();
      await go(TEAM, "/admin");
      expect(session).toHaveBeenCalledOnce();
      expect((await go(TEAM, "/help")).status).toBe(404);
    }
  });
});
