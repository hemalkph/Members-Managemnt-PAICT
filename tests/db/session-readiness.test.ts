// Class sessions: their checklist, lifecycle, who can see and tick what, and that
// planning a session never touches fees or tute stock.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
// Reads as the owner on their own connection, so they never change who \`db\` is acting as.
let ownerDb: pg.Client;
let editor: Actor;
let owner: Actor;
let outsider: Actor;
let classId: string;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => (await ownerDb.query(sql, params)).rows;

const SAVE =
  "select public.save_class_session($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, null, 'Unit 4', $8, $9) as id";
async function addSession(mode: "physical" | "online", start = "2027-03-01 08:00+05:30", link: string | null = null) {
  await actAs(db, editor);
  const end = start.replace("08:00", "11:00");
  return (await q(SAVE, [null, null, classId, mode, start, end, null, link, null]))[0].id as string;
}
const checks = async (session: string) => {
  return own(
    "select id, kind, done, skipped, checked_at from public.session_checks where session_id = $1 order by kind",
    [session],
  );
};
const version = async (session: string) => {
  return (await own("select version from public.class_sessions where id = $1", [session]))[0].version as number;
};

beforeAll(async () => {
  db = await session();
  ownerDb = await session();
  editor = { kind: "user", id: await createPerson(db, { pageAccess: { class_ops: "edit" } }), aal: "aal2" };
  owner = { kind: "user", id: await createPerson(db) };
  outsider = { kind: "user", id: await createPerson(db) };
  const batch = await createBatch(db);
  classId = (
    await q("insert into public.fee_classes (batch_id, name, mode) values ($1, 'Theory', 'both') returning id", [batch])
  )[0].id;
});
afterAll(async () => {
  await db.end();
  await ownerDb.end();
});

describe("checklist", () => {
  test("a physical session starts with hall, staff, paper, printing and tutes, an online one with link and LMS", async () => {
    expect((await checks(await addSession("physical"))).map((c) => c.kind)).toEqual([
      "hall",
      "paper",
      "printing",
      "staff",
      "tutes",
    ]);
    expect((await checks(await addSession("online"))).map((c) => c.kind)).toEqual(["link", "lms", "paper", "staff"]);
  });

  test("an online link must be https", async () => {
    await actAs(db, editor);
    expect(
      await outcome(db, SAVE, [
        null,
        null,
        classId,
        "online",
        "2027-03-02 08:00+05:30",
        "2027-03-02 10:00+05:30",
        null,
        "zoom.example/abc",
        null,
      ]),
    ).toBe("23514");
  });

  test("changing the mode swaps the checks that no longer apply", async () => {
    const s = await addSession("physical");
    await actAs(db, editor);
    await q(SAVE, [
      s,
      await version(s),
      classId,
      "online",
      "2027-03-01 08:00+05:30",
      "2027-03-01 11:00+05:30",
      null,
      "https://meet.example/x",
      null,
    ]);
    expect((await checks(s)).map((c) => c.kind)).toEqual(["link", "lms", "paper", "staff"]);
  });

  test("linking a paper stamps the check, so a later paper edit can be seen as newer", async () => {
    const s = await addSession("physical");
    await asOwner(db);
    const paper = (await q("insert into public.papers (title) values ('Mock 3') returning id"))[0].id;
    const paperCheck = (await checks(s)).find((c) => c.kind === "paper")!;
    await actAs(db, editor);
    await q("select public.update_session_checks($1, $2::jsonb)", [
      s,
      JSON.stringify([{ id: paperCheck.id, paper_id: paper, done: true }]),
    ]);
    const stamped = (await checks(s)).find((c) => c.kind === "paper")!.checked_at as Date;
    expect(stamped).not.toBeNull();
    await asOwner(db);
    await q("update public.papers set title = 'Mock 3 v2', updated_at = now() + interval '1 minute' where id = $1", [
      paper,
    ]);
    const edited = (await q("select updated_at from public.papers where id = $1", [paper]))[0].updated_at as Date;
    expect(edited.getTime()).toBeGreaterThan(stamped.getTime());
  });
});

describe("who can tick", () => {
  test("an owner ticks their own check but cannot reassign or skip it, and an outsider sees nothing", async () => {
    const s = await addSession("physical");
    const hall = (await checks(s)).find((c) => c.kind === "hall")!;
    await actAs(db, editor);
    await q("select public.update_session_checks($1, $2::jsonb)", [
      s,
      JSON.stringify([{ id: hall.id, owner_id: id(owner) }]),
    ]);

    await actAs(db, owner);
    expect((await q("select id from public.class_sessions where id = $1", [s])).length).toBe(1);
    expect(
      await outcome(db, "select public.update_session_checks($1, $2::jsonb)", [
        s,
        JSON.stringify([{ id: hall.id, done: true, evidence: "Hall B booked" }]),
      ]),
    ).toBe("ok");
    expect(
      await outcome(db, "select public.update_session_checks($1, $2::jsonb)", [
        s,
        JSON.stringify([{ id: hall.id, skipped: true }]),
      ]),
    ).toBe("42501");
    expect(await outcome(db, "update public.session_checks set done = false where id = $1", [hall.id])).toBe("42501");

    await actAs(db, outsider);
    expect((await q("select id from public.class_sessions where id = $1", [s])).length).toBe(0);
    expect((await q("select id from public.session_checks where session_id = $1", [s])).length).toBe(0);
    expect(
      await outcome(db, "select public.update_session_checks($1, $2::jsonb)", [
        s,
        JSON.stringify([{ id: hall.id, done: false }]),
      ]),
    ).toBe("42501");
  });
});

describe("lifecycle", () => {
  test("starting with open checks needs a reason, and a stale version is refused", async () => {
    const s = await addSession("physical");
    await actAs(db, editor);
    const v1 = await version(s);
    await actAs(db, editor);
    expect(await outcome(db, "select public.set_session_state($1, $2, 'published')", [s, v1])).toBe("ok");
    expect(await outcome(db, "select public.set_session_state($1, $2, 'running')", [s, v1])).toBe("40001");
    expect(await outcome(db, "select public.set_session_state($1, $2, 'running')", [s, v1 + 1])).toBe("22023");
    expect(
      await outcome(db, "select public.set_session_state($1, $2, 'running', 'Printer down, hand copies')", [s, v1 + 1]),
    ).toBe("ok");
    await asOwner(db);
    expect((await q("select state, start_reason from public.class_sessions where id = $1", [s]))[0]).toEqual({
      state: "running",
      start_reason: "Printer down, hand copies",
    });
  });

  test("a cancelled session cancels its duties, tells the person on one, and locks its checks", async () => {
    const s = await addSession("physical", "2027-03-05 08:00+05:30");
    await actAs(db, editor);
    const shift = (
      await q(
        "select public.save_shift(null, null, $1, 'class', '2027-03-05 08:00+05:30', '2027-03-05 11:00+05:30', $2) as id",
        [s, id(owner)],
      )
    )[0].id;
    await q("select public.set_shift_state($1, 1, 'published')", [shift]);
    await q("select public.set_session_state($1, $2, 'cancelled')", [s, await version(s)]);
    await asOwner(db);
    expect((await q("select state from public.staff_shifts where id = $1", [shift]))[0].state).toBe("cancelled");
    expect(
      (
        await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = 'shift.cancelled'", [
          id(owner),
        ])
      )[0].n,
    ).toBe(1);
    const hall = (await checks(s)).find((c) => c.kind === "hall")!;
    await actAs(db, editor);
    expect(
      await outcome(db, "select public.update_session_checks($1, $2::jsonb)", [
        s,
        JSON.stringify([{ id: hall.id, done: true }]),
      ]),
    ).toBe("22023");
  });

  test("planning sessions never changes fees or tute stock", async () => {
    await asOwner(db);
    const count = async () =>
      (
        await q(
          "select (select count(*) from public.fee_classes)::int as c, (select count(*) from public.tute_stock_moves)::int as m",
        )
      )[0];
    const before = await count();
    const s = await addSession("physical", "2027-03-09 08:00+05:30");
    const all = await checks(s);
    await actAs(db, editor);
    await q("select public.update_session_checks($1, $2::jsonb)", [
      s,
      JSON.stringify(all.map((c) => ({ id: c.id, done: true }))),
    ]);
    await q("select public.set_session_state($1, $2, 'published')", [s, await version(s)]);
    await actAs(db, editor);
    await q("select public.set_session_state($1, $2, 'running')", [s, await version(s)]);
    await actAs(db, editor);
    await q("select public.set_session_state($1, $2, 'closed', 'All handed out')", [s, await version(s)]);
    await asOwner(db);
    expect(await count()).toEqual(before);
  });

  test("members without Classes cannot plan sessions", async () => {
    await actAs(db, owner);
    expect(
      await outcome(db, SAVE, [
        null,
        null,
        classId,
        "physical",
        "2027-03-01 08:00+05:30",
        "2027-03-01 09:00+05:30",
        null,
        null,
        null,
      ]),
    ).toBe("42501");
  });
});
