import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(f, "utf8");

/** The code a page or layout runs before it starts sending HTML: from its signature to its first `return (`. */
function beforeFirstPaint(file: string, signature: string) {
  const src = read(file);
  const start = src.indexOf(signature);
  expect(start, `${signature} in ${file}`).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf("return (", start));
}

describe("the app shell paints before its counts", () => {
  const head = beforeFirstPaint("app/(app)/layout.tsx", "export default async function AppLayout");

  it.each(["getBellNotifications", "signedAvatarUrl", "tute_today", '"submissions"'])("the layout does not wait for %s", (call) => {
    expect(head).not.toContain(call);
  });

  it("streams the sidebar counts and the bell in their own boundaries", () => {
    const src = read("app/(app)/layout.tsx");
    // The sidebar itself never suspends (it would hydrate after switching to the phone drawer).
    expect(src).toMatch(/<AppSidebar user=\{user\} counts=\{sidebarCounts\(/);
    expect(src).not.toMatch(/<Suspense[^>]*>\s*<AppSidebar|fallback=\{<AppSidebar/);
    expect(src).toMatch(/<Suspense fallback=\{<BellPlaceholder \/>\}>\s*<BellWithItems/);
  });

  it("marks a sidebar link while its page is on the way", () => {
    const src = read("components/app-sidebar.tsx");
    expect(src).toContain("useLinkStatus");
    expect(src).toContain("<PendingMark");
    expect(src).not.toMatch(/PendingMark[\s\S]*animate-(pulse|ping|spin)/);
  });
});

describe("Dashboard and Overview stream part by part", () => {
  it("Dashboard waits only for the pay month and roles before its title row", () => {
    const head = beforeFirstPaint("app/(app)/dashboard/page.tsx", "export default async function DashboardPage");
    for (const call of ["getSubmissionsForMonth", "getTasks", "getDeadlines", "getMySalary", "bank_details"]) {
      expect(head).not.toContain(call);
    }
    expect(read("app/(app)/dashboard/page.tsx")).toMatch(
      /<CardBoundary[^>]*>\s*<Suspense fallback=\{<DashboardGridSkeleton \/>\}>\s*<DashboardGrid/,
    );
  });

  it("Overview starts its queries without waiting on them", () => {
    const head = beforeFirstPaint("app/(app)/admin/(overview)/page.tsx", "export default async function AdminDashboardPage");
    const awaits = [...head.matchAll(/await ([\w.]+)\(/g)].map((m) => m[1]);
    expect(awaits).toEqual(["requirePage", "createClient", "sendDueRemindersLater"]);
  });

  it.each(["ReviewButton", "Band", "Charts", "Rail"])("Overview's %s has its own error and loading boundary", (part) => {
    expect(read("app/(app)/admin/(overview)/page.tsx")).toMatch(
      new RegExp(`<CardBoundary[^>]*>\\s*<Suspense fallback=\\{[^\\n]*\\}>\\s*<${part}\\b`),
    );
  });

  it("the card boundary is Next's catchError with a retry", () => {
    const src = read("components/card-error.tsx");
    expect(src).toContain('from "next/error"');
    expect(src).toContain("retry");
  });
});

describe("shared queries run once", () => {
  // A Supabase query is a thenable that sends a request each time it is awaited.
  // Overview hands one query to two parts, so it wraps it in Promise.resolve first.
  it("Promise.resolve turns a thenable into one request", async () => {
    let runs = 0;
    const query = { then: (ok: (v: number) => void) => ok(++runs) };
    const once = Promise.resolve(query);
    await Promise.all([once, once]);
    expect(runs).toBe(1);
  });

  it("Overview wraps the queries it shares", () => {
    const src = read("app/(app)/admin/(overview)/page.tsx");
    expect(src).toMatch(/const monthRows = Promise\.resolve\(/);
    expect(src).toMatch(/const members = Promise\.resolve\(/);
  });
});

describe("every page in the build has a loading frame", () => {
  it.each([
    "dashboard",
    "week",
    "work",
    "performance",
    "tasks",
    "notifications",
    "profile",
    "admin/(overview)",
    "admin/tasks",
    "admin/class-ops",
    "admin/team",
    "admin/review",
    "admin/money",
    "admin/members",
  ])("%s", (route) => {
    expect(existsSync(`app/(app)/${route}/loading.tsx`)).toBe(true);
  });
});
