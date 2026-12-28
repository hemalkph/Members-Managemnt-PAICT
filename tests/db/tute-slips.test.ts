// Tute slips: ticking a name takes one copy of each tute off the shelf, once. Short shelves owe, and undo puts
// back exactly what was taken.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, createTute, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let editor: Actor;
let viewer: Actor;
let admin: Actor;
let batch = "";
let cls = "";
let theory = "";
let notes = "";
let ids: string[] = [];
let n = 0;
const MONTH = "2026-12-01";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  const rows = await q(sql, params);
  await actAs(db, editor);
  return rows;
};
const give = async (students: string[], request = randomUUID()) =>
  (await q("select public.tute_give($1, $2, $3, $4) as r", [cls, MONTH, students, request]))[0].r as { given: number; owed: number };
const takeBack = async (students: string[] | null, request: string | null = null) =>
  (await q("select public.tute_take_back($1, $2, $3, $4) as n", [cls, MONTH, students, request]))[0].n as number;
const count = (tute: string, copies: number) => q("select public.tute_stock_count($1, $2)", [tute, copies]);
const left = async (tute: string) => (await own("select coalesce(sum(qty), 0)::int as n from public.tute_stock_moves where tute_id = $1", [tute]))[0].n;
const board = async () =>
  ((await q("select public.tute_give_board($1) as b", [MONTH]))[0].b as {
    id: string; waiting: number; students: number; posted: number; listed: boolean;
    tutes: { id: string; given: number; owed: number; heads: number; later: boolean }[];
  }[]).find((c) => c.id === cls)!;
const names = async () =>
  (await q("select public.tute_give_students($1, $2) as s", [cls, MONTH]))[0].s as { id: string; name: string; have: string[]; owed: string[] }[];

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  editor = { kind: "user", id: await createPerson(db, { pageAccess: { tutes: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { tutes: "view" } }), aal: "aal2" };
  batch = await createBatch(db);
});

// A fresh class of five each time: four come to the hall and one gets the tutes by post.
beforeEach(async () => {
  n += 1;
  await actAs(db, admin);
  cls = (await q("select public.fee_class_save(null, $1, $2, true) as id", [batch, `Slips ${Date.now()} ${n}`]))[0].id;
  theory = await createTute(db, cls, `Theory ${Date.now()} ${n}`, [`'${MONTH}'`]);
  notes = await createTute(db, cls, `Notes ${Date.now()} ${n}`, [`'${MONTH}'`]);
  await own("insert into public.fee_month_imports (class_id, month, unique_student_count) values ($1, $2, 5)", [cls, MONTH]);
  ids = (
    await own(
      `insert into public.fee_month_students (class_id, month, student_key, full_name, whatsapp_norm, institute)
       select $1, $2, 'key-' || i, 'Student ' || i || ' of ' || $3::text, '9477000000' || i, case when i = 5 then 'Online' else 'Hall' end
       from generate_series(1, 5) i returning id, full_name`,
      [cls, MONTH, n],
    )
  )
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .map((r) => r.id as string);
  await count(theory, 10);
  await count(notes, 10);
});

afterAll(() => db.end());

describe("giving", () => {
  test("a tick gives one copy of every tute, and ticking again gives nothing more", async () => {
    expect(await board()).toMatchObject({ students: 4, waiting: 4, posted: 1, listed: true });
    const request = randomUUID();
    expect(await give([ids[0], ids[1]], request)).toEqual({ given: 4, owed: 0 });
    expect(await give([ids[0], ids[1]], request)).toEqual({ given: 0, owed: 0 });
    expect(await give([ids[1]])).toEqual({ given: 0, owed: 0 });
    expect(await left(theory)).toBe(8);
    expect(await left(notes)).toBe(8);
    const moves = await own("select kind, qty, class_id, month::text, ref_id from public.tute_stock_moves where class_id = $1", [cls]);
    expect(moves).toHaveLength(2);
    expect(moves[0]).toMatchObject({ kind: "class_issue", qty: -2, class_id: cls, month: MONTH });
    expect((await own("select count(*)::int as n from public.tute_slips where class_id = $1", [cls]))[0].n).toBe(1);
    expect(await board()).toMatchObject({ waiting: 2 });
    expect((await names()).map((s) => s.have.length)).toEqual([2, 2, 0, 0]);
  });

  test("two people ticking the same name at once give one copy", async () => {
    const other = await session();
    try {
      await actAs(other, admin);
      await db.query("begin");
      await give([ids[0]]);
      const late = other.query("select public.tute_give($1, $2, $3, $4) as r", [cls, MONTH, [ids[0]], randomUUID()]);
      await db.query("commit");
      expect((await late).rows[0].r).toEqual({ given: 0, owed: 0 });
    } finally {
      await other.end();
    }
    expect(await left(theory)).toBe(9);
  });

  test("a short shelf owes the rest, and new copies go to those who waited", async () => {
    await count(notes, 1);
    expect(await give(ids.slice(0, 3))).toEqual({ given: 4, owed: 2 });
    expect(await left(notes)).toBe(0);
    const before = await board();
    expect(before.waiting).toBe(1);
    expect(before.tutes.find((t) => t.id === notes)).toMatchObject({ given: 1, owed: 2 });
    expect(await outcome(db, "select public.tute_give_owed($1, $2, $3)", [cls, MONTH, notes])).toBe("P0001");

    await count(notes, 1);
    expect((await q("select public.tute_give_owed($1, $2, $3) as n", [cls, MONTH, notes]))[0].n).toBe(1);
    expect((await names())[1].owed).toEqual([]);
    expect((await names())[2].owed).toEqual([notes]);
    expect(await left(notes)).toBe(0);
  });

  test("a tute kept for later is not given, and giving it later reaches everybody", async () => {
    await q("select public.tute_give_later($1, $2, $3, true)", [cls, MONTH, notes]);
    expect(await give(ids.slice(0, 4))).toEqual({ given: 4, owed: 0 });
    expect(await board()).toMatchObject({ waiting: 0 });
    await q("select public.tute_give_later($1, $2, $3, false)", [cls, MONTH, notes]);
    expect(await board()).toMatchObject({ waiting: 4 });
    expect(await give(ids.slice(0, 4))).toEqual({ given: 4, owed: 0 });
    expect(await left(theory)).toBe(6);
  });

  test("a counted room gives copies without names, once, and never more than the shelf has", async () => {
    const heads = (copies: number, request: string) =>
      outcome(db, "select public.tute_give_heads($1, $2, $3, $4, $5)", [cls, MONTH, [theory], copies, request]);
    const request = randomUUID();
    expect(await heads(3, request)).toBe("ok");
    expect(await heads(3, request)).toBe("ok");
    expect(await left(theory)).toBe(7);
    expect(await heads(8, randomUUID())).toBe("P0001");
    expect((await board()).tutes.find((t) => t.id === theory)).toMatchObject({ given: 3, heads: 3 });
    expect(await takeBack(null, request)).toBe(1);
    expect(await left(theory)).toBe(10);
  });

  test("an uncounted shelf has to be counted first", async () => {
    await actAs(db, admin);
    await createTute(db, cls, `New ${Date.now()} ${n}`, [`'${MONTH}'`]);
    await actAs(db, editor);
    expect(await outcome(db, "select public.tute_give($1, $2, $3, $4)", [cls, MONTH, [ids[0]], randomUUID()])).toBe("P0001");
    expect(await left(theory)).toBe(10);
  });
});

describe("taking back", () => {
  test("puts back what was given, and nothing for a copy that was only owed", async () => {
    await count(notes, 0);
    await give([ids[0]]);
    expect(await takeBack([ids[0]])).toBe(2);
    expect(await left(theory)).toBe(10);
    expect(await left(notes)).toBe(0);
    expect(await board()).toMatchObject({ waiting: 4 });
    expect((await q("select given_this from public.tute_stock_summary($1) where tute_id = $2", [MONTH, theory]))[0].given_this).toBe(0);
    expect(await takeBack([ids[0]])).toBe(0);
  });

  test("undo takes back one tap only, not what the student had before", async () => {
    await q("select public.tute_give_later($1, $2, $3, true)", [cls, MONTH, notes]);
    await give([ids[0]]);
    await q("select public.tute_give_later($1, $2, $3, false)", [cls, MONTH, notes]);
    const request = randomUUID();
    await give(ids.slice(0, 4), request);
    expect(await takeBack(null, request)).toBe(7);
    expect((await names())[0].have).toEqual([theory]);
    expect(await left(notes)).toBe(10);
  });
});

test("the slips list shows today's slip until everything on it is taken back", async () => {
  await give(ids.slice(0, 2));
  const mine = async () =>
    ((await q("select public.tute_slips_list() as s"))[0].s as { class_id: string; students: number; tutes: { given: number }[] }[]).filter((s) => s.class_id === cls);
  expect(await mine()).toMatchObject([{ students: 2, tutes: [{ given: 2 }, { given: 2 }] }]);
  await takeBack(ids.slice(0, 2));
  expect(await mine()).toEqual([]);
});

test("the search finds a name or the end of a phone number, and only students who come to the hall", async () => {
  const find = async (text: string) => (await q("select name from public.tute_give_find($1, $2) where class_id = $3", [MONTH, text, cls])).map((r) => r.name);
  const third = `Student 3 of ${n}`;
  expect(await find(third.toLowerCase())).toEqual([third]);
  // Every class of this file has this phone number, and the box shows six students.
  expect((await q("select * from public.tute_give_find($1, '0770000003')", [MONTH])).length).toBe(6);
  expect(await find(`student 5 of ${n}`)).toEqual([]);
  expect(await find("s")).toEqual([]);
});

test("viewers read but never give, and nobody writes the tables directly", async () => {
  await actAs(db, viewer);
  expect(await outcome(db, "select public.tute_give_board($1)", [MONTH])).toBe("ok");
  expect(await outcome(db, "select public.tute_give_students($1, $2)", [cls, MONTH])).toBe("ok");
  const request = randomUUID();
  expect(await outcome(db, "select public.tute_give($1, $2, $3, $4)", [cls, MONTH, [ids[0]], request])).toBe("42501");
  expect(await outcome(db, "select public.tute_give_heads($1, $2, $3, 1, $4)", [cls, MONTH, [theory], request])).toBe("42501");
  expect(await outcome(db, "select public.tute_give_owed($1, $2, $3)", [cls, MONTH, theory])).toBe("42501");
  expect(await outcome(db, "select public.tute_take_back($1, $2, $3)", [cls, MONTH, [ids[0]]])).toBe("42501");
  expect(await outcome(db, "select public.tute_give_later($1, $2, $3, true)", [cls, MONTH, theory])).toBe("42501");
  await actAs(db, admin);
  expect(await outcome(db, "select * from public.tute_slip_items")).toBe("42501");
  expect(await outcome(db, "delete from public.tute_slips")).toBe("42501");
  await actAs(db, { kind: "user", id: await createPerson(db), aal: "aal2" });
  expect(await outcome(db, "select public.tute_give_board($1)", [MONTH])).toBe("42501");
  expect(await outcome(db, "select * from public.tute_give_find($1, 'student')", [MONTH])).toBe("42501");
});

test("Speed Post is on for a new batch", async () => {
  expect((await own("select post_pilot from public.batches where id = $1", [batch]))[0].post_pilot).toBe(true);
});
