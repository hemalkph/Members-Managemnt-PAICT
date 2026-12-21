// Speed Post contents: one resolver turns reviewed rows, card sets, extras and individual
// choices into parcels and identical-contents trays. Made-up students from 990001.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";
import { buildDecember, copies, issues, MONTH, NOV, postScenario, type Preview, type Row } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let month = "";
let nov = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  const rows = await q(sql, params);
  await actAs(db, poster);
  return rows;
};
const row = (id: number, over: Row = {}): Row => ({
  source_row: id - 989999,
  stable_key: String(id),
  name: `Student ${id}`,
  address: `No ${id}, Test Road`,
  city: "Kandy",
  mobile1: "",
  mobile2: "",
  description: "",
  display_name: `Student ${id}`,
  phone1: null,
  phone2: null,
  card_code: null,
  content_month: month,
  sets: 1,
  new_student: false,
  issues: [],
  ...over,
});
const setup = () => postScenario(db, poster);

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  const [m] = await q(`select to_char(${MONTH}, 'YYYY-MM') as m, to_char(${NOV}, 'YYYY-MM') as n`);
  month = m.m;
  nov = m.n;
});

afterAll(() => db.end());

describe("one parcel, one label", () => {
  test("a row with two sets and two linked siblings with one set each both make 1 parcel with 2 guides", async () => {
    const s = await setup();
    const { cls, card } = await s.newClass("Revision");
    const guide = await s.tute(cls, "Guide");
    await s.upload(card, [row(990001, { sets: 2 })]);
    let p = await s.preview();
    expect([p.totals.parcels, p.groups.reduce((n, g) => n + g.parcels, 0), copies(p, guide)]).toEqual([1, 1, 2]);

    await s.upload(card, [row(990002, { address: "No 2, Shared Road" }), row(990003, { address: "No 2, Shared Road" })]);
    // A shared address alone is two parcels.
    expect((await s.preview()).totals.parcels).toBe(2);
    await q("select public.post_draft_household($1, $2::uuid[], true)", [s.draft, [await s.rowId("990002"), await s.rowId("990003")]]);
    p = await s.preview();
    expect([p.totals.parcels, p.groups.reduce((n, g) => n + g.parcels, 0), copies(p, guide)]).toEqual([1, 1, 2]);
    await q("select public.post_draft_household($1, $2::uuid[], false)", [s.draft, [await s.rowId("990002")]]);
    expect((await s.preview()).totals.parcels).toBe(2);
  });
});

describe("choices", () => {
  test("Add, Send only, remove, final quantity, hold and a class change", async () => {
    const s = await setup();
    const { cls, card } = await s.newClass("Revision");
    const guide = await s.tute(cls, "Guide");
    const practice = await s.tute(cls, "Practice");
    const novGuide = await s.tute(cls, "November guide", [NOV]);
    const extra = await s.tute(cls, "Extra", []);
    await s.upload(card, [row(990011), row(990012), row(990013), row(990014), row(990015)]);

    await s.choose("990011", [{ action: "add", tute_id: extra, qty: 1 }]);
    await s.choose("990012", [{ action: "only", tute_id: novGuide, month: nov, qty: 1 }]);
    await s.choose("990013", [{ action: "exclude", tute_id: practice }]);
    await s.choose("990014", [{ action: "final", tute_id: guide, qty: 3 }]);
    await q("select public.post_draft_row_save($1, $2::jsonb)", [await s.rowId("990015"), JSON.stringify({ hold_reason: "Moved house" })]);

    let p = await s.preview();
    expect(p.totals).toMatchObject({ parcels: 4, held: 1, books: 3 + 1 + 1 + 4, extras: 1 });
    expect([copies(p, guide), copies(p, practice), copies(p, novGuide), copies(p, extra)]).toEqual([1 + 1 + 3, 1 + 1, 1, 1]);

    // The class gets another December tute: everyone on the class set gets it, Send only does not.
    const late = await s.tute(cls, "Late sheet");
    p = await s.preview();
    expect(copies(p, late)).toBe(3);

    // Clearing the choices goes back to the class set.
    await s.choose("990012", []);
    expect(copies(await s.preview(), novGuide)).toBe(0);
  });

  test("an empty set and a quantity over 10 block release", async () => {
    const s = await setup();
    const { card } = await s.newClass("Empty");
    await s.upload(card, [row(990021)]);
    expect(issues(await s.preview(), "empty-set")).toBe(1);
    const { cls: c2, card: card2 } = await s.newClass("Big");
    const guide = await s.tute(c2, "Guide");
    await s.upload(card2, [row(990022)]);
    await s.choose("990022", [{ action: "final", tute_id: guide, qty: 10 }, { action: "add", tute_id: guide, qty: 2 }]);
    expect(issues(await s.preview(), "qty-range")).toBe(1);
  });

  test("new students wait for a choice; a bulk choice covers only the rows chosen", async () => {
    const s = await setup();
    const { cls, card } = await s.newClass("Theory");
    await s.tute(cls, "Guide");
    const starter = await s.tute(cls, "Starter", []);
    await s.extras(card, [{ tute_id: starter, qty: 1 }]);
    await s.upload(card, [row(990031, { new_student: true }), row(990032, { new_student: true })]);
    expect(issues(await s.preview(), "extras-pending")).toBe(2);
    await s.decide([await s.rowId("990031"), await s.rowId("990032")], true);
    let p = await s.preview();
    expect([issues(p, "extras-pending"), copies(p, starter)]).toEqual([0, 2]);

    await s.upload(card, [row(990031, { new_student: true }), row(990032, { new_student: true }), row(990033, { new_student: true })]);
    const pendingAfterAddingOne = issues(await s.preview(), "extras-pending");
    expect(pendingAfterAddingOne).toBe(1);

    // Changing the card's extras asks again.
    await s.extras(card, [{ tute_id: starter, qty: 2 }]);
    p = await s.preview();
    expect(issues(p, "extras-pending")).toBe(3);
  });
});

describe("the December example", () => {
  test("194 rows make 193 parcels in 8 trays and 408 books", async () => {
    const s = await setup();
    const { mrNew } = await buildDecember(s);

    let p = await s.preview();
    expect(p.blockers).toEqual([]);
    expect(p.groups.map((x) => x.parcels)).toEqual([149, 2, 24, 14, 1, 1, 1, 1]);
    expect(p.groups.map((x) => x.kind)).toEqual(["bulk", "bulk", "bulk", "bulk", "special", "special", "special", "special"]);
    expect(p.totals).toMatchObject({ rows: 194, parcels: 193, base_sets: 195, extras: 18, books: 408 });
    expect(p.groups.map((x) => x.books)).toEqual([298, 6, 48, 42, 5, 4, 3, 2]);

    // Keep cards separate: Tray A splits into the Full Payment and regular cards.
    await q("select public.post_draft_grouping($1, 'card')", [s.draft]);
    p = await s.preview();
    expect(p.groups.map((x) => x.parcels).sort((a, b) => b - a).slice(0, 2)).toEqual([104, 45]);
    expect(p.totals).toMatchObject({ parcels: 193, books: 408 });
    await q("select public.post_draft_grouping($1, 'contents')", [s.draft]);

    // No extras for the 15 new 08 Month Revision students: C and D merge, 393 books.
    await s.decide(mrNew, false);
    p = await s.preview();
    expect(p.groups.map((x) => x.parcels)).toEqual([149, 2, 38, 1, 1, 1, 1]);
    expect(p.totals).toMatchObject({ parcels: 193, books: 393 });
  });
});

describe("earlier deliveries", () => {
  test("an earlier smaller quantity of the same title goes to review", async () => {
    const s = await setup();
    const { cls, card } = await s.newClass("Revision");
    const guide = await s.tute(cls, "Guide");
    await s.upload(card, [row(990051, { sets: 2 })]);
    await asOwner(db);
    const round = (await q(`insert into public.post_rounds (batch_id, month, kind) values ($1, ${MONTH}, 'main') returning id`, [s.batch]))[0].id;
    const parcel = (await q("insert into public.post_parcels (round_id, number, student_key, full_name, address) values ($1, 1, 'id:990051', 'x', 'x') returning id", [round]))[0].id;
    await q(`insert into public.post_parcel_items (parcel_id, tute_id, student_key, month, qty) values ($1, $2, 'id:990051', ${MONTH}, 1)`, [parcel, guide]);
    await actAs(db, poster);
    expect(issues(await s.preview(), "prior-qty")).toBe(1);
  });

  test("a November kit already posted and a December set left out are not sent again in a top-up", async () => {
    const s = await setup();
    const { cls, card } = await s.newClass("Grand Revision");
    const dec = await s.tute(cls, "Dec guide");
    const novGuide = await s.tute(cls, "Nov guide", [NOV]);
    await s.upload(card, [row(990041, { content_month: nov }), row(990042)]);
    await s.choose("990041", [{ action: "only", tute_id: novGuide, month: nov, qty: 1 }]);
    expect((await s.preview()).totals.books).toBe(2);

    // The main round went out: 990041 got the November kit and the December set was left out on purpose.
    await asOwner(db);
    const round = (await q(`insert into public.post_rounds (batch_id, month, kind) values ($1, ${MONTH}, 'main') returning id`, [s.batch]))[0].id;
    const parcel = (await q("insert into public.post_parcels (round_id, number, student_key, full_name, address) values ($1, 1, 'id:990041', 'x', 'x') returning id", [round]))[0].id;
    await q(`insert into public.post_parcel_items (parcel_id, tute_id, student_key, month, qty) values ($1, $2, 'id:990041', ${NOV}, 1)`, [parcel, novGuide]);
    await q(`insert into public.post_omissions (student_key, tute_id, month, draft_id) values ('id:990041', $1, ${MONTH}, $2)`, [dec, s.draft]);
    await q("update public.post_drafts set state = 'released' where id = $1", [s.draft]);
    await actAs(db, poster);

    const topUp = (await q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id;
    const up = (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [topUp, card, JSON.stringify([row(990041), row(990041, { stable_key: "990041", source_row: 5, content_month: nov, description: "NOV" })])]))[0].id;
    await q("select public.post_draft_apply($1, $2, 0)", [topUp, up]);
    const ids = (await own("select id from public.post_draft_rows where draft_id = $1", [topUp])).map((r) => r.id);
    await q("select public.post_draft_rows_confirm($1, $2::uuid[])", [topUp, ids]);
    const p = (await q("select public.post_draft_preview($1) as p", [topUp]))[0].p as Preview;
    expect([p.totals.parcels, p.totals.books, copies(p, dec), copies(p, novGuide)]).toEqual([0, 0, 0, 0]);
  });
});
