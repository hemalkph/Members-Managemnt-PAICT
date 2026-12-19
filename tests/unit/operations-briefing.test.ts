import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const money = vi.hoisted(() => ({ getMoneyPage: vi.fn(), getClassMargins: vi.fn() }));
vi.mock("@/lib/money/queries", () => money);

import { getBriefing } from "@/lib/operations/briefing";

const client = (data: unknown[], error: unknown = null) => ({ rpc: () => Promise.resolve({ data, error }) }) as never;
const MAIN = { is_admin: true, is_main_admin: true, page_access: {} };
const ADMIN = { ...MAIN, is_main_admin: false };
const row = (section: string, key: string, total: number) => ({ section, key, total, fresh: 0, names: null });

describe("daily briefing", () => {
  it("leaves out sections with no permitted source and never asks for money", async () => {
    const b = await getBriefing(client([row("open", "late_tasks", 1)]), ADMIN, "2026-12-01");
    expect(b.sections.map((s) => [s.key, s.items.map((i) => i.label)])).toEqual([["open", ["late task"]]]);
    expect(money.getMoneyPage).not.toHaveBeenCalled();
    expect((await getBriefing(client([]), ADMIN, "2026-12-01")).sections).toEqual([]);
  });

  it("dates yesterday across a month end and warns only about known margins", async () => {
    money.getMoneyPage.mockResolvedValue({ months: [{}], fees: [], error: null });
    const c = (name: string, marginCents: number, incomeMissing = false) => ({ name, marginCents, incomeMissing });
    money.getClassMargins.mockResolvedValue({
      report: { classes: [c("Fine", 5), c("No count", -9, true), c("Low", -1), c("Lowest", -5)] },
    });
    const b = await getBriefing(client([row("done", "tasks_done", 2)]), MAIN, "2026-12-01");
    expect(b.sections[0].day).toBe("2026-11-30");
    expect(b.sections[1].items[0]).toMatchObject({ key: "margins", total: 2, names: ["Lowest", "Low"] });
  });

  it("says a money source failed instead of showing zero, and fails whole when the briefing does", async () => {
    money.getMoneyPage.mockRejectedValue(new Error("down"));
    const b = await getBriefing(client([]), MAIN, "2026-12-01");
    expect(b.sections[0].items[0].total).toBeNull();
    await expect(getBriefing(client([], { code: "X" }), ADMIN, "2026-12-01")).rejects.toThrow();
  });
});
