import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getOperation } from "@/lib/operations/queries";
import { OPERATION_KEYS, visibleOperations } from "@/lib/operations/summary";

type Result = { data?: unknown; count?: number | null; error?: { message: string } | null };

/** A Supabase stand-in: records each call and answers every query with `answer`. */
function fakeClient(answer: (table: string) => Result) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const builder = (table: string): unknown =>
    new Proxy(
      {},
      {
        get(_, method: string) {
          if (method === "then") {
            const r = answer(table);
            return (resolve: (v: Result) => void) => resolve({ data: null, count: null, error: null, ...r });
          }
          return (...args: unknown[]) => {
            calls.push({ table, method, args });
            return builder(table);
          };
        },
      },
    );
  const client = {
    from: (table: string) => {
      calls.push({ table, method: "from", args: [] });
      return builder(table);
    },
    rpc: (fn: string) => {
      calls.push({ table: fn, method: "rpc", args: [] });
      return Promise.resolve({ data: null, error: null, ...answer(fn) });
    },
  };
  return { client: client as never, calls };
}

const MAIN = { is_admin: true, is_main_admin: true, page_access: {} };
const OVERVIEW_ONLY = {
  is_admin: true,
  is_main_admin: false,
  page_access: { overview: "view", tasks: "none", papers: "none", review: "none", tutes: "none", class_ops: "none" },
};
const DAY = "2026-12-18";

describe("operations overview", () => {
  it("shows an overview-only admin no groups and runs no query", async () => {
    expect(visibleOperations(OVERVIEW_ONLY)).toEqual([]);
    const { client, calls } = fakeClient(() => ({ count: 5 }));
    for (const key of OPERATION_KEYS) expect(await getOperation(client, OVERVIEW_ONLY, key, DAY)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("drops a group once its page grant is revoked", async () => {
    const granted = { ...OVERVIEW_ONLY, page_access: { ...OVERVIEW_ONLY.page_access, tasks: "view" } };
    const { client } = fakeClient(() => ({ count: 2 }));
    expect(visibleOperations(granted)).toEqual(["late_tasks", "blockers"]);
    expect((await getOperation(client, granted, "late_tasks", DAY))?.count).toBe(2);
    expect(await getOperation(client, OVERVIEW_ONLY, "late_tasks", DAY)).toBeNull();
  });

  it("never shows an unavailable source as zero", async () => {
    const { client } = fakeClient(() => ({ error: { message: "timeout" } }));
    for (const key of OPERATION_KEYS) {
      const group = await getOperation(client, MAIN, key, DAY);
      expect(group?.count).toBeNull();
      expect(group?.detail).toBe("Could not check");
    }
  });

  it("counts more than 1,000 tasks without loading rows", async () => {
    const { client, calls } = fakeClient(() => ({ count: 1500 }));
    const group = await getOperation(client, MAIN, "late_tasks", DAY);
    expect(group).toMatchObject({ count: 1500, severity: "act", detail: "1,500 open tasks past the due day" });
    const select = calls.find((c) => c.method === "select");
    expect(select?.args[1]).toEqual({ count: "exact", head: true });
    expect(calls).toContainEqual({ table: "tasks", method: "lt", args: ["due_date", DAY] });
  });

  it("reads tute stock and the review queue from their summaries", async () => {
    const { client } = fakeClient((fn) =>
      fn === "tute_today"
        ? { data: { low: 2, out: 1, late: 0, due_soon: 4 } }
        : fn === "review_waiting_summary"
          ? { data: [{ waiting: 9, over_limit: 3, oldest_at: null, oldest_month: "2026-11-01" }] }
          : { data: 24 },
    );
    expect(await getOperation(client, MAIN, "tutes", DAY)).toMatchObject({ count: 3, detail: "1 out of stock, 2 low", severity: "act" });
    expect(await getOperation(client, MAIN, "review", DAY)).toMatchObject({
      count: 3,
      detail: "9 items waiting, limit 24 h",
      href: "/admin/review?status=pending&month=2026-11",
    });
  });

  it("counts sessions not ready once each, and duties with no one", async () => {
    const { client } = fakeClient((table) =>
      table === "session_checks"
        ? { data: [{ session_id: "a" }, { session_id: "a" }, { session_id: "b" }] }
        : { count: 1 },
    );
    expect(await getOperation(client, MAIN, "sessions", DAY)).toMatchObject({
      count: 3,
      detail: "2 sessions not ready in the next 3 days, 1 duty has no one",
      severity: "act",
      href: "/admin/class-ops?tab=sessions",
    });
  });

  it("re-checks access on every refresh", () => {
    const action = readFileSync("lib/actions/operations.ts", "utf8");
    expect(action).toMatch(/getActionContext\(\{ page: "overview" \}\)/);
    expect(action).toMatch(/getOperation\(ctx\.supabase, ctx\.profile/);
  });
});
