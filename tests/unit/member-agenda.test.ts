import { describe, expect, it } from "vitest";
import { buildAgenda, groupMyDay, itemsOn, type StageRow, type TaskRow } from "@/lib/agenda/build";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-17";
const paper = { id: "p1", title: "Unit 4 model paper", status: "in_progress" };

const stage = (over: Partial<StageRow> = {}): StageRow => ({
  id: "s1",
  owner_id: ME,
  stage: "typeset_si",
  status: "in_progress",
  start_date: "2026-12-16",
  due_date: "2026-12-18",
  due_at: null,
  paper,
  ...over,
});
const task = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: "t1",
  assignee_id: ME,
  title: "Design the class poster",
  due_date: TODAY,
  priority: "normal",
  paper_stage_id: null,
  sent_back_at: null,
  fix_note: null,
  ...over,
});
const build = (rows: Partial<Parameters<typeof buildAgenda>[1]>) =>
  buildAgenda(ME, { stages: [], tasks: [], returned: [], ...rows });

describe("member agenda", () => {
  it("counts a stage and its own task once", () => {
    const items = build({ stages: [stage()], tasks: [task({ id: "t-stage", paper_stage_id: "s1" })] });
    expect(items.map((i) => i.key)).toEqual(["stage:s1"]);
    expect(itemsOn(items, TODAY, TODAY)).toHaveLength(1);
  });

  it("lists overdue tasks apart and never on a day", () => {
    const items = build({ tasks: [task({ due_date: "2026-12-15" })] });
    const day = groupMyDay(items, TODAY);
    expect(day.overdue.map((i) => i.id)).toEqual(["t1"]);
    expect(day.today).toEqual([]);
    expect(itemsOn(items, "2026-12-15", TODAY)).toEqual([]);
  });

  it("keeps a waiting stage on its work days and out of overdue", () => {
    const items = build({ stages: [stage({ status: "waiting", start_date: "2026-12-10", due_date: "2026-12-12" })] });
    expect(items[0].state).toBe("waiting");
    expect(groupMyDay(items, TODAY).overdue).toEqual([]);
    expect(itemsOn(build({ stages: [stage({ status: "waiting" })] }), TODAY, TODAY)).toHaveLength(1);
  });

  it("keeps undated tasks reachable under no date", () => {
    const day = groupMyDay(build({ tasks: [task({ due_date: null })] }), TODAY);
    expect(day.undated.map((i) => i.id)).toEqual(["t1"]);
    expect(day.today).toEqual([]);
  });

  it("puts a due time after midnight in Colombo on the next day", () => {
    // 20:00 UTC on the 17th is 01:30 on the 18th in Colombo.
    const items = build({
      stages: [stage({ start_date: "2026-12-18", due_date: "2026-12-18", due_at: "2026-12-17T20:00:00Z" })],
    });
    expect(itemsOn(items, "2026-12-17", TODAY)).toEqual([]);
    expect(itemsOn(items, "2026-12-18", TODAY)).toHaveLength(1);
  });

  it("shows returned work and tasks sent back to fix in their own groups", () => {
    const items = build({
      tasks: [task({ sent_back_at: "2026-12-16T05:00:00Z", fix_note: "Use the new logo" })],
      returned: [{ id: "w1", user_id: ME, title: "Typed pages", date_done: "2026-12-14" }],
    });
    const day = groupMyDay(items, TODAY);
    expect(day.fix.map((i) => i.sub)).toEqual(["To fix: Use the new logo"]);
    expect(day.returned.map((i) => i.href)).toEqual(["/work/w1/edit"]);
    expect(day.today).toEqual([]);
  });

  it("never shows another member's entry", () => {
    const items = build({
      stages: [stage({ owner_id: OTHER })],
      tasks: [task({ assignee_id: OTHER })],
      returned: [{ id: "w2", user_id: OTHER, title: "Their work", date_done: null }],
    });
    expect(items).toEqual([]);
  });

  it("sorts high priority first, then by day", () => {
    const items = build({
      tasks: [
        task({ id: "a", title: "Later", due_date: TODAY }),
        task({ id: "b", title: "Urgent", due_date: TODAY, priority: "high" }),
      ],
      stages: [stage()],
    });
    expect(itemsOn(items, TODAY, TODAY).map((i) => i.id)).toEqual(["b", "a", "s1"]);
  });

  it("only lets open tasks be finished from a row", () => {
    const items = build({ stages: [stage()], tasks: [task()] });
    expect(items.filter((i) => i.canFinish).map((i) => i.key)).toEqual(["task:t1"]);
  });
});

describe("my week page", () => {
  it("reads its views from the shared module, not from a client file", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync("app/(app)/week/page.tsx", "utf8");
    // A value imported from a "use client" file is only a reference on the server.
    expect(page).toMatch(/import \{ WEEK_VIEWS, type WeekView \} from "@\/lib\/agenda\/build"/);
    expect(readFileSync("components/agenda/week-views.tsx", "utf8")).not.toMatch(/export const /);
  });
});
