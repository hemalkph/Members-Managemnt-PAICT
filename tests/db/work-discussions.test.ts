// Replies and mentions on tasks and paper notes: a reply stays on its own task,
// mentions stay inside the people on the task, a former assignee is out, and
// old paper notes keep working.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let admin: Actor;
let member: Actor;
let other: Actor;
let taskA = "";
let taskB = "";

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const post = async (who: Actor, task: string, parent: string | null, body: string, mentions: string[] = [], files: string[] = []) => {
  await actAs(db, who);
  return outcome(db, "select public.post_task_comment($1, $2, $3, $4::uuid[], $5::uuid[])", [task, parent, body, mentions, files]);
};
const notes = async (user: string, kind: string) => {
  await asOwner(db);
  return (await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = $2", [user, kind]))[0].n;
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db) };
  other = { kind: "user", id: await createPerson(db) };
  await asOwner(db);
  const add = async (title: string) =>
    (await q("insert into public.tasks (title, assignee_id, created_by) values ($1, $2, $3) returning id", [title, id(member), id(admin)]))[0]
      .id as string;
  taskA = await add("Design the poster");
  taskB = await add("Upload the recording");
});
afterAll(() => db.end());

describe("task replies", () => {
  test("the assignee and the admin talk on the task, the author is never told", async () => {
    expect(await post(member, taskA, null, "Which size?")).toBe("ok");
    expect(await notes(id(admin), "task.reply")).toBe(1);
    expect(await notes(id(member), "task.reply")).toBe(0);
  });

  test("a reply to a comment on another task is refused", async () => {
    expect(await post(member, taskB, null, "Started")).toBe("ok");
    await asOwner(db);
    const commentB = (await q("select id from public.task_comments where task_id = $1", [taskB]))[0].id;
    expect(await post(admin, taskA, commentB, "Wrong thread")).toBe("22023");
  });

  test("a mention outside the people on the task is refused, inside it notifies once", async () => {
    expect(await post(admin, taskA, null, "See this", [id(other)])).toBe("22023");
    expect(await post(admin, taskA, null, "Use A3", [id(member)])).toBe("ok");
    expect(await notes(id(member), "task.mention")).toBe(1);
    // Mentioned, so not also told about a plain reply.
    expect(await notes(id(member), "task.reply")).toBe(0);
  });

  test("someone else cannot read or write the thread", async () => {
    await actAs(db, other);
    expect((await q("select * from public.task_comments where task_id = $1", [taskA])).length).toBe(0);
    expect(await post(other, taskA, null, "Hello")).toBe("42501");
    expect(await outcome(db, "insert into public.task_comments (task_id, body) values ($1, 'x')", [taskA])).toBe("42501");
  });

  test("a reply points only to the author's own files on the task", async () => {
    await asOwner(db);
    const file = async (task: string, by: string) =>
      (
        await q("insert into public.task_files (task_id, kind, storage_path, file_name, size_bytes, uploaded_by) values ($1, 'work', $2, 'a.pdf', 10, $3) returning id", [
          task,
          `${task}/work/${Math.random()}.pdf`,
          by,
        ])
      )[0].id as string;
    const mine = await file(taskB, id(member));
    const onOther = await file(taskA, id(member));
    expect(await post(member, taskB, null, "Here it is", [], [mine])).toBe("ok");
    expect(await post(member, taskB, null, "Wrong task", [], [onOther])).toBe("22023");
    expect(await post(admin, taskB, null, "Not mine", [], [mine])).toBe("22023");
  });

  test("a former assignee is out once the task moves on", async () => {
    await asOwner(db);
    await q("update public.tasks set assignee_id = $2 where id = $1", [taskB, id(other)]);
    expect(await post(member, taskB, null, "Can I still see it?")).toBe("42501");
    await actAs(db, member);
    expect((await q("select * from public.task_comments where task_id = $1", [taskB])).length).toBe(0);
    // Nor fetch a fresh copy of a file on it, even their own.
    expect((await q("select * from public.task_files where task_id = $1", [taskB])).length).toBe(0);
  });

  test("stage tasks are discussed on the paper instead", async () => {
    await asOwner(db);
    const paper = (await q("insert into public.papers (title, exam_day) values ('Discussion paper', current_date + 7) returning id"))[0].id;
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
    expect(await post(member, stageTask, null, "Hi")).toBe("22023");
  });
});

describe("paper note replies", () => {
  test("an old note without replies still reads, a reply must be on the same paper", async () => {
    await asOwner(db);
    const p1 = (await q("insert into public.papers (title, exam_day) values ('Notes 1', current_date + 7) returning id"))[0].id;
    const p2 = (await q("insert into public.papers (title, exam_day) values ('Notes 2', current_date + 7) returning id"))[0].id;
    const note = (await q("insert into public.paper_notes (paper_id, author_id, body) values ($1, $2, 'Q12 answer is 3') returning id", [p1, id(admin)]))[0].id;
    expect((await q("select parent_id from public.paper_notes where id = $1", [note]))[0].parent_id).toBeNull();
    const typist = await createPerson(db);
    expect(await outcome(db, "insert into public.paper_notes (paper_id, parent_id, author_id, body) values ($1, $2, $3, 'Fixed')", [p1, note, typist])).toBe("ok");
    expect((await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = 'paper.reply'", [id(admin)]))[0].n).toBe(1);
    expect(await outcome(db, "insert into public.paper_notes (paper_id, parent_id, author_id, body) values ($1, $2, $3, 'Fixed')", [p2, note, id(admin)])).toBe("22023");
  });
});
