// Leave and cover: answers go stale when a duty changes, nobody approves their own
// leave, two planners can't both decide, and approved leave is recorded once.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let ownerDb: pg.Client;
let planner: Actor;
let planner2: Actor;
let ana: Actor;
let ben: Actor;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => (await ownerDb.query(sql, params)).rows;

let day = 10;
/** A published duty for `who` on its own new day, plus that day. */
async function duty(who: Actor) {
  day += 1;
  const date = `2027-05-${String(day).padStart(2, "0")}`;
  await actAs(db, planner);
  const sid = (
    await q("select public.save_shift(null, null, null, 'office', $1::timestamptz, $2::timestamptz, $3) as id", [
      `${date} 08:00+05:30`,
      `${date} 12:00+05:30`,
      id(who),
    ])
  )[0].id as string;
  await q("select public.set_shift_state($1, 1, 'published')", [sid]);
  return { sid, date };
}
async function ask(who: Actor, date: string, covers: { shift_id: string; proposed_id: string | null }[]) {
  await actAs(db, who);
  return (await q("select public.request_leave($1, $1, 'Family', $2::jsonb) as id", [date, JSON.stringify(covers)]))[0]
    .id as string;
}
const requestVersion = async (r: string) =>
  (await own("select version from public.leave_requests where id = $1", [r]))[0].version as number;
const decide = async (who: Actor, r: string, approve: boolean, v?: number, client: pg.Client = db) => {
  const version = v ?? (await requestVersion(r));
  await actAs(client, who);
  return outcome(client, "select public.decide_leave($1, $2, $3, '')", [r, version, approve]);
};

beforeAll(async () => {
  db = await session();
  ownerDb = await session();
  planner = { kind: "user", id: await createPerson(db, { pageAccess: { roster: "edit" } }), aal: "aal2" };
  planner2 = { kind: "user", id: await createPerson(db, { pageAccess: { class_ops: "edit" } }), aal: "aal2" };
  ana = { kind: "user", id: await createPerson(db) };
  ben = { kind: "user", id: await createPerson(db) };
});
afterAll(async () => {
  await db.end();
  await ownerDb.end();
});

describe("cover", () => {
  test("the person asked sees the duty and who asks, never the reason", async () => {
    const { sid, date } = await duty(ana);
    const r = await ask(ana, date, [{ shift_id: sid, proposed_id: id(ben) }]);
    await actAs(db, ben);
    const asks = await q("select * from public.my_cover_asks()");
    const mine = asks.filter((a) => a.request_id === r);
    expect(mine).toHaveLength(1);
    expect(mine[0].shift_id).toBe(sid);
    expect(JSON.stringify(asks)).not.toContain("Family");
    await actAs(db, planner);
    expect((await q("select * from public.my_cover_asks()")).filter((a) => a.request_id === r)).toEqual([]);
    await actAs(db, ben);
    await q("select public.respond_cover($1, $2, false)", [r, sid]);
    expect((await q("select * from public.my_cover_asks()")).filter((a) => a.request_id === r)).toEqual([]);
  });

  test("members get colleagues' names and nothing else", async () => {
    await actAs(db, ben);
    const rows = await q("select * from public.active_member_names()");
    expect(rows.some((r) => r.id === id(ana))).toBe(true);
    expect(Object.keys(rows[0]).sort()).toEqual(["id", "name"]);
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.active_member_names()")).toBe("42501");
  });

  test("an accepted cover moves the duty, and the leave is recorded once without its reason", async () => {
    const { sid, date } = await duty(ana);
    const r = await ask(ana, date, [{ shift_id: sid, proposed_id: id(ben) }]);
    await actAs(db, ben);
    expect(await outcome(db, "select public.respond_cover($1, $2, true)", [r, sid])).toBe("ok");
    expect(await decide(planner, r, true)).toBe("ok");
    expect((await own("select assignee_id from public.staff_shifts where id = $1", [sid]))[0].assignee_id).toBe(
      id(ben),
    );
    const off = await own("select note from public.member_days_off where user_id = $1 and day_from = $2", [
      id(ana),
      date,
    ]);
    expect(off).toEqual([{ note: "Approved leave" }]);
    expect(
      (
        await own("select array_agg(event order by created_at) as e from public.shift_events where shift_id = $1", [
          sid,
        ])
      )[0].e,
    ).toEqual(["assigned", "published", "covered"]);
  });

  test("an answer given after the duty changed is stale", async () => {
    const { sid, date } = await duty(ana);
    const r = await ask(ana, date, [{ shift_id: sid, proposed_id: id(ben) }]);
    await actAs(db, planner);
    const v = (await own("select version from public.staff_shifts where id = $1", [sid]))[0].version;
    await q("select public.save_shift($1, $2, null, 'office', $3::timestamptz, $4::timestamptz, $5)", [
      sid,
      v,
      `${date} 09:00+05:30`,
      `${date} 12:00+05:30`,
      id(ana),
    ]);
    await actAs(db, ben);
    expect(await outcome(db, "select public.respond_cover($1, $2, true)", [r, sid])).toBe("40001");
  });

  test("a declined cover leaves a gap owned by the planner, and tasks stay where they were", async () => {
    const { sid, date } = await duty(ana);
    await own("insert into public.tasks (title, assignee_id, due_date) values ('Mark scripts', $1, $2)", [
      id(ana),
      date,
    ]);
    const r = await ask(ana, date, [{ shift_id: sid, proposed_id: id(ben) }]);
    await actAs(db, ben);
    await q("select public.respond_cover($1, $2, false)", [r, sid]);
    await actAs(db, planner);
    const result = (await q("select public.decide_leave($1, $2, true, '') as r", [r, await requestVersion(r)]))[0].r;
    expect(result).toEqual({ state: "approved", covered: 0, gaps: 1 });
    expect(
      (await own("select assignee_id, vacancy_owner_id from public.staff_shifts where id = $1", [sid]))[0],
    ).toEqual({
      assignee_id: null,
      vacancy_owner_id: id(planner),
    });
    expect(
      (await own("select assignee_id from public.tasks where title = 'Mark scripts' and due_date = $1", [date]))[0]
        .assignee_id,
    ).toBe(id(ana));
  });

  test("only the proposed person can answer", async () => {
    const { sid, date } = await duty(ana);
    const r = await ask(ana, date, [{ shift_id: sid, proposed_id: id(ben) }]);
    await actAs(db, planner);
    expect(await outcome(db, "select public.respond_cover($1, $2, true)", [r, sid])).toBe("42501");
  });
});

describe("deciding", () => {
  test("a planner cannot approve their own leave", async () => {
    await actAs(db, planner);
    const r = (await q("select public.request_leave('2027-06-01', '2027-06-02', '', '[]'::jsonb) as id"))[0].id;
    expect(await decide(planner, r, true)).toBe("42501");
    expect(await decide(planner2, r, true)).toBe("ok");
  });

  test("two planners deciding at once: the second is told it changed", async () => {
    const r = await ask(ana, "2027-06-10", []);
    const v = await requestVersion(r);
    expect(await decide(planner, r, true, v)).toBe("ok");
    expect(await decide(planner2, r, false, v)).toBe("40001");
    expect(
      (
        await own(
          "select count(*)::int as n from public.member_days_off where user_id = $1 and day_from = '2027-06-10'",
          [id(ana)],
        )
      )[0].n,
    ).toBe(1);
  });

  test("approved leave cannot be removed as a day off, but an overlapping personal day off stays editable", async () => {
    await actAs(db, ana);
    const personal = (await q("select public.day_off_add('2027-06-20', '2027-06-21', 'Trip') as id"))[0].id;
    const r = await ask(ana, "2027-06-21", []);
    expect(await decide(planner, r, true)).toBe("ok");
    const leaveOff = (await own("select day_off_id from public.leave_requests where id = $1", [r]))[0].day_off_id;
    await actAs(db, ana);
    expect(await outcome(db, "select public.day_off_delete($1)", [leaveOff])).toBe("22023");
    expect(await outcome(db, "select public.day_off_delete($1)", [personal])).toBe("ok");
  });

  test("members cannot read someone else's leave reason", async () => {
    const r = await ask(ana, "2027-06-25", []);
    await actAs(db, ben);
    expect((await q("select reason from public.leave_requests where id = $1", [r])).length).toBe(0);
    await actAs(db, ben);
    expect(
      (await q("select note from public.team_days_off('2027-06-01', '2027-06-30')")).every((d) => d.note !== "Family"),
    ).toBe(true);
  });
});
