// Tute shelf places (rack Phase 2): only Tute stock editors set or clear a booklet's shelf and bay.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createBatch, createPerson, createTute, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let editor: Actor;
let viewer: Actor;
let tuteId = "";
const stamp = Date.now();
const THIS_MONTH = "date_trunc('month', now() at time zone 'Asia/Colombo')::date";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const place = async () => (await q("select rack_shelf, rack_slot from public.class_tutes where id = $1", [tuteId]))[0];

beforeAll(async () => {
  db = await session();
  const admin: Actor = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  editor = { kind: "user", id: await createPerson(db, { pageAccess: { tutes: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { tutes: "view" } }), aal: "aal2" };
  const batch = await createBatch(db);
  await actAs(db, admin);
  const classId = (await q("select public.fee_class_save(null, $1, $2, true) as id", [batch, `Places ${stamp}`]))[0].id;
  tuteId = await createTute(db, classId, `Unit 09 ${stamp}`, [THIS_MONTH], "U09");
});

afterAll(() => db.end());

describe("tute_set_place", () => {
  test("viewers cannot set a place, and nobody can write the columns directly", async () => {
    await actAs(db, viewer);
    expect(await outcome(db, "select public.tute_set_place($1, 'A', 1)", [tuteId])).toBe("42501");
    await actAs(db, editor);
    expect(await outcome(db, "update public.class_tutes set rack_shelf = 'Z' where id = $1", [tuteId])).toBe("42501");
    expect(await place()).toEqual({ rack_shelf: null, rack_slot: null });
  });

  test("editors set a trimmed shelf and bay, and clear both", async () => {
    await actAs(db, editor);
    await q("select public.tute_set_place($1, '  B2  ', 14)", [tuteId]);
    expect(await place()).toEqual({ rack_shelf: "B2", rack_slot: 14 });
    await q("select public.tute_set_place($1, 'C', null)", [tuteId]);
    expect(await place()).toEqual({ rack_shelf: "C", rack_slot: null });
    await q("select public.tute_set_place($1, '   ', null)", [tuteId]);
    expect(await place()).toEqual({ rack_shelf: null, rack_slot: null });
  });

  test("rejects a long shelf name, a bay out of range and a bay with no shelf", async () => {
    await actAs(db, editor);
    expect(await outcome(db, "select public.tute_set_place($1, $2, null)", [tuteId, "x".repeat(21)])).toBe("P0001");
    expect(await outcome(db, "select public.tute_set_place($1, 'A', 0)", [tuteId])).toBe("P0001");
    expect(await outcome(db, "select public.tute_set_place($1, 'A', 1000)", [tuteId])).toBe("P0001");
    expect(await outcome(db, "select public.tute_set_place($1, null, 3)", [tuteId])).toBe("P0001");
    expect(await place()).toEqual({ rack_shelf: null, rack_slot: null });
  });
});
