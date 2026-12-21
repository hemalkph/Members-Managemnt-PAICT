// Daily briefing: Colombo day boundaries, page checks on every read, and a problem is new only once.
// The days are in 2011, so rows from the other test files can't get in the way (before 2006 Colombo was +06:00).
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";

let db: pg.Client;
let main: Actor;
let tasksOnly: Actor;
let overviewOnly: Actor;
let member: Actor;
const DAY = "2011-03-10";

const user = (uid: string): Actor => ({ kind: "user", id: uid, aal: "aal2" });
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  return (await db.query(sql, params)).rows;
};
const briefing = async (who: Actor, day = DAY) => {
  await actAs(db, who);
  const { rows } = await db.query("select * from public.daily_briefing($1)", [day]);
  return new Map(
    rows.map((r) => [r.key as string, r as { section: string; total: number; fresh: number; names: string[] | null }]),
  );
};
const none = { overview: "view", tasks: "none", papers: "none", review: "none", class_ops: "none" } as const;

beforeAll(async () => {
  db = await session();
  const who = await createPerson(db);
  member = user(who);
  main = user(await createPerson(db, { mainAdmin: true }));
  tasksOnly = user(await createPerson(db, { admin: true, pageAccess: { ...none, tasks: "view" } }));
  overviewOnly = user(await createPerson(db, { admin: true, pageAccess: none }));
  const done = (title: string, at: string) =>
    own("insert into public.tasks (title, assignee_id, status, completed_at) values ($1, $2, 'done', $3)", [
      title,
      who,
      at,
    ]);
  await done("Just before", "2011-03-08 23:59:59+05:30");
  await done("First minute", "2011-03-09 00:00:00+05:30");
  await done("Last minute", "2011-03-09 23:59:59+05:30");
  await done("Next day", "2011-03-10 00:00:00+05:30");
  const open = (title: string, due: string) =>
    own("insert into public.tasks (title, assignee_id, status, due_date) values ($1, $2, 'open', $3) returning id", [
      title,
      who,
      due,
    ]);
  await open("Due today", DAY);
  await open("Late since yesterday", "2011-03-09");
  const [old] = await open("Late for a week", "2011-03-03");
  await own(
    "insert into public.work_issues (task_id, kind, category, created_at) values ($1, 'blocker', 'tools', '2011-03-09 23:50+05:30')",
    [old.id],
  );

  // A finished paper stage with its own task: counted under papers only.
  const [p] = await own("insert into public.papers (title) values ('Briefing paper') returning id");
  const [s] = await own(
    "insert into public.paper_stages (paper_id, stage, position, status, completed_at) values ($1, 'typeset_si', 1, 'done', '2011-03-09 12:00+05:30') returning id",
    [p.id],
  );
  await own(
    "insert into public.tasks (title, assignee_id, paper_stage_id, status, completed_at) values ('Stage task', $1, $2, 'done', '2011-03-09 12:00+05:30')",
    [who, s.id],
  );
});
afterAll(() => db.end());

describe("daily briefing", () => {
  test("yesterday runs midnight to midnight in Colombo, and a stage is counted once", async () => {
    const b = await briefing(main);
    expect(b.get("tasks_done")).toMatchObject({ section: "done", total: 2, names: ["Last minute", "First minute"] });
    expect(b.get("stages_done")).toMatchObject({ section: "done", total: 1, names: ["Briefing paper"] });
    expect(b.get("tasks_due")).toMatchObject({ section: "today", total: 1, names: ["Due today"] });
  });

  test("a problem is new in one briefing and carried over in the next", async () => {
    const today = await briefing(main);
    const tomorrow = await briefing(main, "2011-03-11");
    expect(today.get("late_tasks")).toMatchObject({ total: 2, fresh: 1 });
    expect(today.get("blockers")!.fresh).toBe(1);
    expect(tomorrow.get("late_tasks")).toMatchObject({ total: 3, fresh: 1 });
    expect(tomorrow.get("blockers")!.fresh).toBe(0);
    expect(tomorrow.get("blockers")!.total).toBe(today.get("blockers")!.total);
  });

  test("a restricted admin gets only their pages, and nothing when they lose them", async () => {
    expect([...(await briefing(tasksOnly)).keys()].sort()).toEqual([
      "blockers",
      "late_tasks",
      "tasks_done",
      "tasks_due",
    ]);
    expect((await briefing(overviewOnly)).size).toBe(0);
    expect((await briefing(member)).size).toBe(0);
    await own("update public.profiles set page_access = $2 where id = $1", [
      (tasksOnly as { id: string }).id,
      JSON.stringify(none),
    ]);
    expect((await briefing(tasksOnly)).size).toBe(0);
  });
});
