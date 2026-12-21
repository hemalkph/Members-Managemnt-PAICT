// One-off parcels typed in by a coordinator, and sending a title again after it was left out on purpose.
// Made-up people only (IDs from 990001, @example.test).
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { copies, MONTH, postScenario, type Preview } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

const ONE_OFF = {
  display_name: "Test Teacher",
  address: "No 5, Sample Lane",
  city: "Testtown",
  phone1: "0710000001",
  phone2: "",
};

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
});

afterAll(() => db.end());

async function withOneOff() {
  const s = await postScenario(db, poster);
  const { cls, card } = await s.newClass("Grand Revision");
  const guide = await s.tute(cls, "Guide");
  const paper = await s.tute(cls, "Paper");
  await s.upload(card, [s.row(990301), s.row(990302)]);
  const add = (values: object, items: object[], c = card) =>
    q("select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb) as r", [s.draft, c, JSON.stringify(values), JSON.stringify(items)]);
  return { s, cls, card, guide, paper, add };
}

describe("one-off parcels", () => {
  test("go out as their own special with the chosen books, outside the card's student count", async () => {
    const { s, card, guide, paper, add } = await withOneOff();
    const before = await s.preview();
    expect([before.totals.parcels, before.totals.books]).toEqual([2, 4]);

    const [{ r }] = await add(ONE_OFF, [{ tute_id: paper, qty: 3 }]);
    expect(r.revision).toBeGreaterThan(before.revision);
    const p = await s.preview();
    expect([p.totals.parcels, p.totals.books, copies(p, paper), copies(p, guide)]).toEqual([3, 7, 5, 2]);
    expect(p.groups.filter((g) => g.kind === "special").map((g) => g.books)).toEqual([3]);
    expect(p.blockers).toEqual([]);

    const [row] = await s.own("select recipient_key, source_key, address_ok, source ->> 'one_off' as one_off from public.post_draft_rows where id = $1", [r.id]);
    expect(row.recipient_key).toMatch(/^one:/);
    expect([row.source_key === row.recipient_key, row.address_ok, row.one_off]).toEqual([true, true, "true"]);

    // The card's list (Tute stock and class totals) still counts its two students.
    const [list] = await q(`select students from public.post_lists($1, ${MONTH}) where class_id = (select class_id from public.post_cards where id = $2)`, [s.batch, card]);
    expect(list.students).toBe(2);
  });

  test("survive a replacement of the card's file and can be removed before release", async () => {
    const { s, card, paper, add } = await withOneOff();
    const [{ r }] = await add(ONE_OFF, [{ tute_id: paper, qty: 1 }]);

    const up = (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [s.draft, card, JSON.stringify([s.row(990301)])]))[0].id;
    const [{ d }] = await q("select public.post_draft_review($1, $2) as d", [s.draft, up]);
    expect(d.removed.map((x: { key: string }) => x.key), JSON.stringify(d.removed)).toEqual(["id:990302"]);
    await q("select public.post_draft_apply($1, $2, $3)", [s.draft, up, await s.revision()]);
    const left = await s.own("select source_key from public.post_draft_rows where draft_id = $1 order by source_key", [s.draft]);
    expect(left.map((x) => x.source_key)).toEqual(["id:990301", r.key]);
    const [list] = await q(`select students from public.post_lists($1, ${MONTH}) where class_id = (select class_id from public.post_cards where id = $2)`, [s.batch, card]);
    expect(list.students).toBe(1);

    // Only one-off rows can be removed this way.
    const uploaded = await s.rowId("990301");
    expect(await outcome(db, "select public.post_draft_one_off_remove($1)", [uploaded])).toBe("P0001");
    await q("select public.post_draft_one_off_remove($1)", [r.id]);
    expect((await s.preview()).totals.parcels).toBe(1);
  });

  test("need a name, an address, real phones, books and an open draft in the same batch, and edit access", async () => {
    const { s, card, paper, add } = await withOneOff();
    const item = [{ tute_id: paper, qty: 1 }];
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify({ ...ONE_OFF, address: " " }), JSON.stringify(item)])).toBe("22023");
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify({ ...ONE_OFF, display_name: "" }), JSON.stringify(item)])).toBe("22023");
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify({ ...ONE_OFF, phone1: "12345" }), JSON.stringify(item)])).toBe("22023");
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify(ONE_OFF), "[]"])).toBe("P0001");
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify(ONE_OFF), JSON.stringify([{ tute_id: paper, qty: 11 }])])).toBe("P0001");

    const other = await postScenario(db, poster);
    const elsewhere = await other.newClass("Other batch");
    await actAs(db, poster);
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, elsewhere.card, JSON.stringify(ONE_OFF), JSON.stringify(item)])).toBe("P0001");

    await actAs(db, viewer);
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify(ONE_OFF), JSON.stringify(item)])).toBe("42501");
    await actAs(db, poster);
    const [{ r }] = await add(ONE_OFF, item);
    await actAs(db, viewer);
    expect(await outcome(db, "select public.post_draft_one_off_remove($1)", [r.id])).toBe("42501");

    await asOwner(db);
    await q("update public.post_drafts set state = 'released' where id = $1", [s.draft]);
    await actAs(db, poster);
    expect(await outcome(db, "select public.post_draft_one_off_add($1, $2, $3::jsonb, $4::jsonb)", [s.draft, card, JSON.stringify(ONE_OFF), JSON.stringify(item)])).toBe("P0001");
    expect(await outcome(db, "select public.post_draft_one_off_remove($1)", [r.id])).toBe("P0001");
  });
});

describe("sending a title again", () => {
  test("an explicit choice beats a title left out on purpose; without one it stays out", async () => {
    const s = await postScenario(db, poster);
    const { cls, card } = await s.newClass("Grand Revision");
    const dec = await s.tute(cls, "Dec guide");
    await s.upload(card, [s.row(990311)]);
    await asOwner(db);
    await q(`insert into public.post_omissions (student_key, tute_id, month, draft_id) values ('id:990311', $1, ${MONTH}, $2)`, [dec, s.draft]);
    await actAs(db, poster);
    expect(copies(await s.preview(), dec)).toBe(0);

    await s.choose("990311", [{ action: "add", tute_id: dec, qty: 1 }]);
    let p: Preview = await s.preview();
    expect([p.totals.parcels, copies(p, dec)]).toEqual([1, 1]);

    await s.choose("990311", [{ action: "only", tute_id: dec, qty: 2 }]);
    p = await s.preview();
    expect(copies(p, dec)).toBe(2);

    // Leaving it out again restores the remembered omission.
    await s.choose("990311", []);
    expect(copies(await s.preview(), dec)).toBe(0);
  });
});
