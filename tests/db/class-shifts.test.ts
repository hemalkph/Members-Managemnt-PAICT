// Staff shifts: no overlapping published duty, roles respected, and the person on
// duty can start, tick, report and finish, but nothing more.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let ownerDb: pg.Client;
let planner: Actor;
let ana: Actor;
let ben: Actor;
let role: string;
let sessionId: string;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => (await ownerDb.query(sql, params)).rows;

const SAVE = "select public.save_shift($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, $8) as id";
async function shift(
  from: string,
  to: string,
  who: Actor | null,
  opts: { session?: string | null; role?: string | null; publish?: boolean } = {},
) {
  await actAs(db, planner);
  const sid = (
    await q(SAVE, [null, null, opts.session ?? null, "office", from, to, who ? id(who) : null, opts.role ?? null])
  )[0].id as string;
  if (opts.publish !== false) await q("select public.set_shift_state($1, 1, 'published')", [sid]);
  return sid;
}
const version = async (shiftId: string) =>
  (await own("select version from public.staff_shifts where id = $1", [shiftId]))[0].version as number;
const duty = async (
  who: Actor,
  shiftId: string,
  event: string,
  opts: { item?: string; note?: string; v?: number } = {},
) => {
  await actAs(db, who);
  return outcome(db, "select public.record_duty($1, $2, $3, $4, $5)", [
    shiftId,
    opts.v ?? (await version(shiftId)),
    event,
    opts.item ?? null,
    opts.note ?? "",
  ]);
};

beforeAll(async () => {
  db = await session();
  ownerDb = await session();
  planner = { kind: "user", id: await createPerson(db, { pageAccess: { roster: "edit" } }), aal: "aal2" };
  ana = { kind: "user", id: await createPerson(db) };
  ben = { kind: "user", id: await createPerson(db) };
  const section = (await own("insert into public.sections (name) values ('Shift test') returning id"))[0].id;
  role = (
    await own("insert into public.roles (section_id, name) values ($1, 'Invigilator') returning id", [section])
  )[0].id;
  await own("insert into public.member_roles (user_id, role_id) values ($1, $2)", [id(ana), role]);
  const batch = await createBatch(ownerDb);
  const cls = (
    await own(
      "insert into public.fee_classes (batch_id, name, mode) values ($1, 'Revision', 'physical') returning id",
      [batch],
    )
  )[0].id;
  sessionId = (
    await own(
      "insert into public.class_sessions (class_id, mode, starts_at, ends_at, state) values ($1, 'physical', '2027-04-01 08:00+05:30', '2027-04-01 12:00+05:30', 'published') returning id",
      [cls],
    )
  )[0].id;
  await own("insert into public.session_checks (session_id, kind) values ($1, 'hall'), ($1, 'tutes')", [sessionId]);
});
afterAll(async () => {
  await db.end();
  await ownerDb.end();
});

describe("planning", () => {
  test("two overlapping published duties for one person are refused, back to back is fine", async () => {
    await shift("2027-04-02 08:00+05:30", "2027-04-02 12:00+05:30", ana);
    expect(await shift("2027-04-02 12:00+05:30", "2027-04-02 14:00+05:30", ana).then(() => "ok")).toBe("ok");
    const clash = await shift("2027-04-02 11:00+05:30", "2027-04-02 13:00+05:30", ana, { publish: false });
    await actAs(db, planner);
    expect(await outcome(db, "select public.set_shift_state($1, 1, 'published')", [clash])).toBe("22023");
    // A draft may overlap: only published duties count.
    expect((await own("select state from public.staff_shifts where id = $1", [clash]))[0].state).toBe("draft");
  });

  test("an assignee without the duty's role is refused", async () => {
    await actAs(db, planner);
    expect(
      await outcome(db, SAVE, [
        null,
        null,
        null,
        "invigilation",
        "2027-04-03 08:00+05:30",
        "2027-04-03 10:00+05:30",
        id(ben),
        role,
      ]),
    ).toBe("22023");
    expect(
      await outcome(db, SAVE, [
        null,
        null,
        null,
        "invigilation",
        "2027-04-03 08:00+05:30",
        "2027-04-03 10:00+05:30",
        id(ana),
        role,
      ]),
    ).toBe("ok");
  });

  test("an empty published duty is owned by the planner who published it", async () => {
    const gap = await shift("2027-04-04 08:00+05:30", "2027-04-04 10:00+05:30", null);
    expect(
      (await own("select vacancy_owner_id from public.staff_shifts where id = $1", [gap]))[0].vacancy_owner_id,
    ).toBe(id(planner));
  });

  test("a reassignment made from an old version is refused", async () => {
    const s = await shift("2027-04-05 08:00+05:30", "2027-04-05 10:00+05:30", ana);
    const stale = await version(s);
    await actAs(db, planner);
    await q(SAVE, [s, stale, null, "office", "2027-04-05 08:00+05:30", "2027-04-05 11:00+05:30", id(ana), null]);
    expect(
      await outcome(db, SAVE, [
        s,
        stale,
        null,
        "office",
        "2027-04-05 08:00+05:30",
        "2027-04-05 10:00+05:30",
        id(ben),
        null,
      ]),
    ).toBe("40001");
  });

  test("members never see a draft duty", async () => {
    const draft = await shift("2027-04-06 08:00+05:30", "2027-04-06 10:00+05:30", ben, { publish: false });
    await actAs(db, ben);
    expect((await q("select id from public.staff_shifts where id = $1", [draft])).length).toBe(0);
  });
});

describe("on duty", () => {
  test("start once, tick, report and finish with a handover", async () => {
    const s = await shift("2027-04-01 08:00+05:30", "2027-04-01 12:00+05:30", ana, { session: sessionId });
    const tutes = (
      await own("select id from public.session_checks where session_id = $1 and kind = 'tutes'", [sessionId])
    )[0].id;
    expect(await duty(ana, s, "check", { item: tutes })).toBe("22023");
    expect(await duty(ana, s, "start")).toBe("ok");
    expect(await duty(ana, s, "start")).toBe("22023");
    expect(await duty(ana, s, "check", { item: tutes, note: "48 handed out" })).toBe("ok");
    // A resent tick is harmless.
    expect(await duty(ana, s, "check", { item: tutes, note: "48 handed out" })).toBe("ok");
    expect(await duty(ana, s, "issue", { note: "" })).toBe("22023");
    expect(await duty(ana, s, "issue", { note: "Short by 6 tutes" })).toBe("ok");
    expect(await duty(ana, s, "finish", { note: "Keys with the office" })).toBe("ok");
    expect((await own("select done, evidence from public.session_checks where id = $1", [tutes]))[0]).toEqual({
      done: true,
      evidence: "48 handed out",
    });
    expect(
      (
        await own("select array_agg(event order by created_at) as e from public.shift_events where shift_id = $1", [s])
      )[0].e,
    ).toEqual(["assigned", "published", "started", "checked", "checked", "issue", "finished"]);
  });

  test("a former assignee cannot write, and the person on duty cannot read fees or students", async () => {
    const s = await shift("2027-04-07 08:00+05:30", "2027-04-07 10:00+05:30", ana);
    await actAs(db, planner);
    await q(SAVE, [
      s,
      await version(s),
      null,
      "office",
      "2027-04-07 08:00+05:30",
      "2027-04-07 10:00+05:30",
      id(ben),
      null,
    ]);
    expect(await duty(ana, s, "start")).toBe("42501");
    expect(await duty(ben, s, "start")).toBe("ok");
    await actAs(db, ben);
    expect((await q("select id from public.fee_classes")).length).toBe(0);
    expect((await q("select id from public.concession_students")).length).toBe(0);
    const view = (await q("select public.my_duty($1) as d", [s]))[0].d;
    expect(view.id).toBe(s);
    await actAs(db, ana);
    expect((await q("select public.my_duty($1) as d", [s]))[0].d).toBeNull();
  });
});
