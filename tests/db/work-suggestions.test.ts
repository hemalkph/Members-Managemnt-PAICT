// Ready to log: a task has one live work entry however it is logged, two confirmations at once
// give one entry, a rejected entry frees the task, and dismissals are private to their owner.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let other: pg.Client;
let admin: Actor;
let member: Actor;
let someoneElse: Actor;
let role = "";

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

async function doneTask(title: string) {
  await asOwner(db);
  return (
    await q(
      "insert into public.tasks (title, assignee_id, role_id, quantity, status, completed_at) values ($1, $2, $3, 4, 'done', now()) returning id",
      [title, id(member), role],
    )
  )[0].id as string;
}
const log = (client: pg.Client, task: string, source = "task") =>
  outcome(
    client,
    `insert into public.submissions (user_id, role_id, work_month, title, quantity, date_done, task_id, source)
     values ($1, $2, current_date, 'Poster set', 4, current_date, $3, $4)`,
    [id(member), role, task, source],
  );

beforeAll(async () => {
  db = await session();
  other = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db), aal: "aal1" };
  someoneElse = { kind: "user", id: await createPerson(db), aal: "aal1" };
  await asOwner(db);
  const section = (await q("insert into public.sections (name) values ('Ready test') returning id"))[0].id;
  role = (
    await q("insert into public.roles (section_id, name) values ($1, 'Poster designer') returning id", [section])
  )[0].id;
  await q("insert into public.member_roles (user_id, role_id) values ($1, $2)", [id(member), role]);
});
afterAll(async () => {
  await db.end();
  await other.end();
});

describe("one live entry per task", () => {
  test("a second entry for the same task is refused, whether typed in or suggested", async () => {
    const task = await doneTask("Posters A");
    await actAs(db, member);
    expect(await log(db, task, "manual")).toBe("ok");
    expect(await log(db, task, "task")).toBe("23505");
  });

  test("two confirmations at the same moment give one entry", async () => {
    const task = await doneTask("Posters B");
    await actAs(db, member);
    await actAs(other, member);
    await db.query("begin");
    await other.query("begin");
    expect(await log(db, task)).toBe("ok");
    const second = log(other, task);
    await db.query("commit");
    expect(await second).toBe("23505");
    await other.query("rollback");
    await asOwner(db);
    expect(await q("select count(*)::int as n from public.submissions where task_id = $1", [task])).toEqual([{ n: 1 }]);
  });

  test("a rejected entry frees the task, and sending it again while another is live is refused", async () => {
    const task = await doneTask("Posters C");
    await actAs(db, member);
    await log(db, task);
    const [first] = await q("select id from public.submissions where task_id = $1", [task]);
    await actAs(db, admin);
    await q("update public.submissions set status = 'rejected', admin_comment = 'Wrong size' where id = $1", [
      first.id,
    ]);
    await actAs(db, member);
    expect(await log(db, task)).toBe("ok");
    expect(await outcome(db, "update public.submissions set status = 'pending' where id = $1", [first.id])).toBe(
      "23505",
    );
  });

  test("the source only takes the known values and defaults to manual", async () => {
    const task = await doneTask("Posters D");
    await actAs(db, member);
    expect(await log(db, task, "robot")).toBe("23514");
    expect(
      await outcome(
        db,
        `insert into public.submissions (user_id, role_id, work_month, title, quantity, date_done)
         values ($1, $2, current_date, 'Flyer', 1, current_date)`,
        [id(member), role],
      ),
    ).toBe("ok");
    const [row] = await q("select source from public.submissions where title = 'Flyer' and user_id = $1", [id(member)]);
    expect(row.source).toBe("manual");
  });
});

describe("dismissed suggestions", () => {
  test("a member keeps their own and never sees or writes someone else's", async () => {
    await actAs(db, member);
    expect(
      await outcome(db, "insert into public.work_suggestion_dismissals (ref, version) values ('task:abc', '1')"),
    ).toBe("ok");
    expect(await q("select ref, version from public.work_suggestion_dismissals")).toEqual([
      { ref: "task:abc", version: "1" },
    ]);
    await actAs(db, someoneElse);
    expect(await q("select * from public.work_suggestion_dismissals")).toEqual([]);
    expect(
      await outcome(
        db,
        "insert into public.work_suggestion_dismissals (user_id, ref, version) values ($1, 'task:x', '1')",
        [id(member)],
      ),
    ).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.work_suggestion_dismissals")).toBe("42501");
  });
});
