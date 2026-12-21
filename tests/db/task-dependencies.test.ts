// Prerequisites: no loops, no early starts, a waiting task opens once when
// everything it needs is done, and undoing a prerequisite is handled.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let admin: Actor;
let member: Actor;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const addTask = async (title: string) => {
  await asOwner(db);
  return (await q("insert into public.tasks (title, assignee_id, created_by) values ($1, $2, $3) returning id", [title, id(member), id(admin)]))[0]
    .id as string;
};
const needs = async (task: string, requires: string[], client: pg.Client = db) => {
  await actAs(client, admin);
  return outcome(client, "select public.set_task_prerequisites($1, $2::uuid[])", [task, requires]);
};
const status = async (task: string) => {
  await asOwner(db);
  return (await q("select status from public.tasks where id = $1", [task]))[0].status as string;
};
const setStatus = async (who: Actor, task: string, next: string) => {
  await actAs(db, who);
  return outcome(db, "update public.tasks set status = $2 where id = $1", [task, next]);
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db) };
});
afterAll(() => db.end());

describe("links", () => {
  test("a task cannot wait for itself", async () => {
    const a = await addTask("Self");
    expect(await needs(a, [a])).toBe("22023");
  });

  test("a three task loop is refused", async () => {
    const [a, b, c] = [await addTask("Loop A"), await addTask("Loop B"), await addTask("Loop C")];
    expect(await needs(a, [b])).toBe("ok");
    expect(await needs(b, [c])).toBe("ok");
    expect(await needs(c, [a])).toBe("22023");
  });

  test("two opposite links made at the same time cannot both pass", async () => {
    const [a, b] = [await addTask("Race A"), await addTask("Race B")];
    const second = await session();
    try {
      await actAs(db, admin);
      await db.query("begin");
      expect(await outcome(db, "select public.set_task_prerequisites($1, $2::uuid[])", [a, [b]])).toBe("ok");
      // Waits on the first one's lock, then sees the loop.
      const racing = needs(b, [a], second);
      await new Promise((r) => setTimeout(r, 200));
      await db.query("commit");
      expect(await racing).toBe("22023");
    } finally {
      await second.end();
    }
  });

  test("only an editor sets prerequisites", async () => {
    const [a, b] = [await addTask("Edit A"), await addTask("Edit B")];
    await actAs(db, member);
    expect(await outcome(db, "select public.set_task_prerequisites($1, $2::uuid[])", [a, [b]])).toBe("42501");
    expect(await outcome(db, "insert into public.task_dependencies (task_id, requires_id) values ($1, $2)", [a, b])).toBe("42501");
  });
});

describe("waiting and opening", () => {
  test("a task with two prerequisites opens once, only when both are done", async () => {
    const [first, second, child] = [await addTask("Type"), await addTask("Proof"), await addTask("Print")];
    expect(await needs(child, [first, second])).toBe("ok");
    expect(await status(child)).toBe("waiting");

    // Nobody can start it early, not even an editor.
    expect(await setStatus(admin, child, "open")).toBe("22023");
    expect(await setStatus(admin, child, "done")).toBe("22023");

    expect(await setStatus(member, first, "done")).toBe("ok");
    expect(await status(child)).toBe("waiting");
    expect(await setStatus(member, second, "done")).toBe("ok");
    expect(await status(child)).toBe("open");

    await asOwner(db);
    const ready = await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = 'task.ready' and title like '%Print'", [
      id(member),
    ]);
    expect(ready[0].n).toBe(1);
  });

  test("undoing a prerequisite sends an unstarted task back to waiting", async () => {
    const [first, child] = [await addTask("Draft"), await addTask("Send")];
    expect(await needs(child, [first])).toBe("ok");
    expect(await setStatus(member, first, "done")).toBe("ok");
    expect(await status(child)).toBe("open");
    expect(await setStatus(member, first, "open")).toBe("ok");
    expect(await status(child)).toBe("waiting");
  });

  test("a finished child stays finished and its giver is asked to check", async () => {
    const [first, child] = [await addTask("Collect"), await addTask("Count")];
    expect(await needs(child, [first])).toBe("ok");
    expect(await setStatus(member, first, "done")).toBe("ok");
    expect(await setStatus(member, child, "done")).toBe("ok");
    expect(await setStatus(member, first, "open")).toBe("ok");
    expect(await status(child)).toBe("done");
    await asOwner(db);
    const check = await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = 'task.prerequisite_reopened' and title like '%Count'", [
      id(admin),
    ]);
    expect(check[0].n).toBe(1);
  });

  test("a prerequisite cannot be cancelled or deleted while others wait for it", async () => {
    const [first, child] = [await addTask("Book hall"), await addTask("Seat plan")];
    expect(await needs(child, [first])).toBe("ok");
    expect(await setStatus(admin, first, "cancelled")).toBe("22023");
    await actAs(db, admin);
    expect(await outcome(db, "delete from public.tasks where id = $1", [first])).toBe("23503");
    // Taking the link out frees it.
    expect(await needs(child, [])).toBe("ok");
    expect(await status(child)).toBe("open");
    expect(await setStatus(admin, first, "cancelled")).toBe("ok");
  });

  test("stage tasks cannot take part", async () => {
    await asOwner(db);
    const paper = (await q("insert into public.papers (title, exam_day) values ('Deps paper', current_date + 7) returning id"))[0].id;
    const stage = (
      await q("insert into public.paper_stages (paper_id, stage, position, status) values ($1, 'create_si', 1, 'in_progress') returning id", [paper])
    )[0].id;
    const stageTask = (
      await q("insert into public.tasks (title, assignee_id, created_by, paper_stage_id) values ('Create', $1, $2, $3) returning id", [
        id(member),
        id(admin),
        stage,
      ])
    )[0].id;
    const plain = await addTask("Plain");
    expect(await needs(stageTask, [plain])).toBe("22023");
    expect(await needs(plain, [stageTask])).toBe("22023");
  });
});
