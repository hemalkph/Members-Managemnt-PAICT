// Label studio: a saved set opens again as it was, an older copy never overwrites a newer one, and only
// people who can edit Speed Post get in. Made-up students.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let editor: Actor;
let viewer: Actor;
const doc = (name: string) => ({
  classes: [{ tray: 1, name, special: false, tutes: ["Guide"], last: 1, rows: [{ slot: 1, name: "Student 990901", address: "No 1, Test Road", city: "Kandy", phone1: null, phone2: null, ref: "" }] }],
});
const SAVE = "select public.post_label_set_save($1, $2, $3::jsonb, $4) as rev";
const save = async (id: string, name: string, rev: number, d: object = doc("27GR")) => (await db.query(SAVE, [id, name, JSON.stringify(d), rev])).rows[0].rev as number;
const list = async () => (await db.query("select public.post_label_sets_list() as l")).rows[0].l as { id: string; name: string; classes: object[] }[];

beforeAll(async () => {
  db = await session();
  editor = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
});
afterAll(() => db.end());

describe("label sets", () => {
  test("a set is saved, listed, opened, changed and deleted", async () => {
    await actAs(db, editor);
    const id = randomUUID();
    expect(await save(id, " December labels ", 0)).toBe(1);
    expect((await list()).find((s) => s.id === id)).toMatchObject({ name: "December labels", classes: [{ tray: 1, name: "27GR", special: false, labels: 1 }] });
    expect(await save(id, "December labels", 1, doc("27GRF.P"))).toBe(2);
    const got = (await db.query("select public.post_label_set_get($1) as s", [id])).rows[0].s;
    expect(got).toEqual({ id, name: "December labels", rev: 2, doc: doc("27GRF.P") });
    await db.query("select public.post_label_set_delete($1)", [id]);
    expect((await list()).some((s) => s.id === id)).toBe(false);
  });

  test("a save from an older copy is refused and changes nothing", async () => {
    await actAs(db, editor);
    const id = randomUUID();
    await save(id, "Shared", 0);
    await save(id, "Newer", 1);
    expect(await outcome(db, SAVE, [id, "Older", JSON.stringify(doc("x")), 1])).toBe("P0001");
    expect((await list()).find((s) => s.id === id)?.name).toBe("Newer");
  });

  test("people who can only look at Speed Post can't list, open, save or delete", async () => {
    await actAs(db, editor);
    const id = randomUUID();
    await save(id, "Private", 0);
    await actAs(db, viewer);
    for (const [sql, params] of [
      ["select public.post_label_sets_list()", []],
      ["select public.post_label_set_get($1)", [id]],
      [SAVE, [id, "Mine", JSON.stringify(doc("x")), 1]],
      ["select public.post_label_set_delete($1)", [id]],
    ] as [string, unknown[]][])
      expect(await outcome(db, sql, params)).toBe("42501");
    expect(await outcome(db, "select * from public.post_label_sets", [])).toBe("42501");
  });
});
