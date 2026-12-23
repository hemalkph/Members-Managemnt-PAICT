// The same student in two classes: remove one row or keep both in one parcel. And own contents under Specials.
// Made-up students from 990401.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { copies, MONTH, postScenario, type Row } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;

type PageRow = { id: string; card_id: string; source: { name: string }; matches: string[]; twins: { id: string }[]; removed: boolean; household: string | null; hold_reason: string | null };

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
});

afterAll(() => db.end());

/** Two classes sharing one title: A has shared + onlyA, B has shared + onlyB. */
async function scenario() {
  const s = await postScenario(db, poster);
  const a = await s.newClass("Grand Revision");
  const b = await s.newClass("08 Month Revision");
  const shared = await s.tute(a.cls, "Shared");
  await s.own(`insert into public.class_month_tutes (class_id, tute_id, month) values ($1, $2, ${MONTH})`, [b.cls, shared]);
  const onlyA = await s.tute(a.cls, "Only A");
  const onlyB = await s.tute(b.cls, "Only B");
  const overview = async () => (await s.q(`select public.post_draft_overview($1, ${MONTH}) as o`, [s.batch]))[0].o;
  const page = async (filter = "all") =>
    (await s.q("select public.post_draft_rows_page($1, $2) as p", [s.draft, filter]))[0].p.rows as PageRow[];
  const on = async (card: string, name: string, filter = "all") => (await page(filter)).find((r) => r.card_id === card && r.source.name === name)!;
  const listed = async (cls: string) =>
    (await s.q(`select students from public.post_lists($1, ${MONTH}) where class_id = $2`, [s.batch, cls]))[0].students as number;
  const remove = (ids: string[]) => s.q("select public.post_draft_rows_remove($1, $2::uuid[])", [s.draft, ids]);
  const restore = (ids: string[]) => s.q("select public.post_draft_rows_restore($1, $2::uuid[])", [s.draft, ids]);
  const same = (ids: string[], yes: boolean) => s.q("select public.post_draft_same_learner($1, $2::uuid[], $3)", [s.draft, ids, yes]);
  return { ...s, a, b, shared, onlyA, onlyB, overview, page, on, listed, remove, restore, same };
}

const noId = (over: Row = {}) => ({ stable_key: null, name: "Student 990410", mobile1: "0770000410", phone1: "0770000410", ...over });
const special = (p: { groups: { kind: string; parcels: number }[] }) => p.groups.filter((g) => g.kind === "special").reduce((n, g) => n + g.parcels, 0);

describe("own contents", () => {
  test("an extra tute moves the student to Specials, and the class set takes them out again", async () => {
    const s = await scenario();
    await s.upload(s.a.card, [s.row(990401), s.row(990402)]);
    expect([(await s.overview()).counts.specials, special(await s.preview())]).toEqual([0, 0]);

    await s.choose("990401", [{ action: "add", tute_id: s.onlyB, qty: 1 }]);
    expect((await s.page("specials")).map((r) => r.source.name)).toEqual(["Student 990401"]);
    expect([(await s.overview()).counts.specials, special(await s.preview())]).toEqual([1, 1]);

    await s.choose("990401", []);
    expect([(await s.overview()).counts.specials, special(await s.preview())]).toEqual([0, 0]);
  });
});

describe("the same student in two classes", () => {
  test("the same ID in both files is asked about; removing one leaves an ordinary parcel for the class that stays", async () => {
    const s = await scenario();
    const listB = [s.row(990403), s.row(990404)];
    await s.upload(s.a.card, [s.row(990401), s.row(990403)]);
    await s.upload(s.b.card, listB);

    expect((await s.overview()).counts).toMatchObject({ rows: 4, overlaps: 2, two_classes: 2, specials: 2, removed: 0 });
    let p = await s.preview();
    expect([p.totals.learners, p.totals.parcels, p.totals.books, special(p)]).toEqual([3, 3, 7, 1]);

    const inB = await s.on(s.b.card, "Student 990403");
    await s.remove([inB.id]);
    expect((await s.overview()).counts).toMatchObject({ rows: 3, overlaps: 0, two_classes: 0, specials: 0, holds: 0, removed: 1 });
    p = await s.preview();
    expect([p.totals.rows, p.totals.learners, p.totals.parcels, p.totals.books, p.totals.held, special(p)]).toEqual([3, 3, 3, 6, 0, 0]);
    expect([copies(p, s.shared), copies(p, s.onlyA), copies(p, s.onlyB)]).toEqual([3, 2, 1]);
    expect([await s.listed(s.a.cls), await s.listed(s.b.cls)]).toEqual([2, 1]);
    expect((await s.overview()).cards.find((c: { id: string }) => c.id === s.b.card)).toMatchObject({ rows: 1, held: 0 });
    expect((await s.page("removed")).map((r) => [r.source.name, r.removed])).toEqual([["Student 990403", true]]);

    // The same file again, a changed file, then one without them: never back by itself, never a conflict.
    const stage = async (rows: Row[]) =>
      (await s.q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [s.draft, s.b.card, JSON.stringify(rows)]))[0].id;
    for (const rows of [listB, [s.row(990403, { address: "No 9, New Road" }), s.row(990404)], [s.row(990404)], listB]) {
      const up = await stage(rows);
      const [{ d }] = await s.q("select public.post_draft_review($1, $2) as d", [s.draft, up]);
      expect([d.added, d.removed, d.conflicts]).toEqual([[], [], []]);
      await s.q("select public.post_draft_apply($1, $2, $3)", [s.draft, up, await s.revision()]);
      expect([(await s.preview()).totals.rows, await s.listed(s.b.cls)]).toEqual([3, 1]);
    }

    await s.restore([inB.id]);
    expect((await s.overview()).counts).toMatchObject({ rows: 4, overlaps: 2, removed: 0, holds: 0 });
    expect([(await s.preview()).totals.books, await s.listed(s.b.cls)]).toEqual([7, 2]);

    // They bought both: one special parcel, decided, still shown as a pair.
    await s.same([inB.id, (await s.on(s.a.card, "Student 990403")).id], true);
    expect((await s.overview()).counts).toMatchObject({ overlaps: 0, two_classes: 2, specials: 2 });
    expect(special(await s.preview())).toBe(1);
  });

  test("without an ID the same mobile is asked about; different students keep their own parcels", async () => {
    const s = await scenario();
    await s.upload(s.a.card, [s.row(990410, noId())]);
    await s.upload(s.b.card, [s.row(990410, noId())]);
    const ids = (await s.page("matches")).map((r) => r.id);
    expect(ids).toHaveLength(2);
    // Same home too, but the two-class question comes first.
    expect((await s.overview()).counts).toMatchObject({ overlaps: 2, homes: 0, specials: 0 });
    expect((await s.preview()).totals.parcels).toBe(2);

    await s.same(ids, false);
    expect((await s.overview()).counts).toMatchObject({ overlaps: 0, two_classes: 0, homes: 2 });
    expect((await s.preview()).totals.parcels).toBe(2);
  });

  test("a pair already joined and sharing a parcel can still lose one class", async () => {
    const s = await scenario();
    await s.upload(s.a.card, [s.row(990410, noId())]);
    await s.upload(s.b.card, [s.row(990410, noId())]);
    const ids = (await s.page()).map((r) => r.id);
    await s.q("select public.post_draft_household($1, $2::uuid[], true)", [s.draft, ids]);
    await s.same(ids, true);
    expect((await s.preview()).totals).toMatchObject({ rows: 2, learners: 1, parcels: 1, books: 3 });

    await s.remove([(await s.on(s.a.card, "Student 990410")).id]);
    const [left] = await s.page();
    expect([left.card_id, left.household, left.twins]).toEqual([s.b.card, null, []]);
    const p = await s.preview();
    expect([p.totals.books, special(p), (await s.overview()).counts.specials]).toEqual([2, 0, 0]);
  });

  test("release posts and labels only the class that stays, and a top-up keeps the row removed", async () => {
    const s = await scenario();
    await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
    for (const t of [s.shared, s.onlyA, s.onlyB]) await s.stock(t, 5);
    await s.upload(s.a.card, [s.row(990403, { description: "27GRDEC" })]);
    await s.upload(s.b.card, [s.row(990403, { description: "278MRDEC" })]);
    await s.remove([(await s.on(s.b.card, "Student 990403")).id]);

    const labels = (await s.q("select public.post_draft_labels($1) as l", [s.draft]))[0].l.labels;
    expect(labels.map((l: { ref: string; special: boolean }) => [l.ref, l.special])).toEqual([["27GRDEC", false]]);
    const p = await s.preview();
    const [{ id: round }] = await s.q("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, randomUUID()]);
    const items = await s.own("select i.tute_id from public.post_parcel_items i join public.post_parcels x on x.id = i.parcel_id where x.round_id = $1", [round]);
    expect(items.map((i) => i.tute_id).sort()).toEqual([s.shared, s.onlyA].sort());

    const [{ id: topUp }] = await s.q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]);
    const [{ id: up }] = await s.q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [topUp, s.b.card, JSON.stringify([s.row(990403), s.row(990405)])]);
    await s.q("select public.post_draft_apply($1, $2, 0)", [topUp, up]);
    const [{ p: next }] = await s.q("select public.post_draft_preview($1) as p", [topUp]);
    expect([next.totals.rows, next.totals.learners, copies(next, s.onlyB)]).toEqual([1, 1, 1]);
  });

  test("without an ID a removed row stays removed through the same file, a new address and a top-up", async () => {
    const s = await scenario();
    await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
    for (const t of [s.shared, s.onlyA, s.onlyB]) await s.stock(t, 5);
    await s.upload(s.a.card, [s.row(990410, noId())]);
    await s.upload(s.b.card, [s.row(990410, noId())]);
    await s.remove([(await s.on(s.b.card, "Student 990410")).id]);
    const again = async (draft: string, over: Row, revision: number) => {
      const [{ id: up }] = await s.q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [draft, s.b.card, JSON.stringify([s.row(990410, noId(over))])]);
      await s.q("select public.post_draft_apply($1, $2, $3)", [draft, up, revision]);
      return (await s.q("select public.post_draft_preview($1) as p", [draft]))[0].p;
    };
    for (const over of [{}, { address: "No 9, New Road" }]) {
      expect((await again(s.draft, over, await s.revision())).totals).toMatchObject({ rows: 1, books: 2 });
    }
    const p = await s.preview();
    await s.q("select public.post_draft_release($1, $2, $3, $4)", [s.draft, p.revision, p.fingerprint, randomUUID()]);
    const [{ id: topUp }] = await s.q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]);
    expect((await again(topUp, {}, 0)).totals).toMatchObject({ rows: 0, parcels: 0 });
  });

  test("a hold set earlier survives; nobody can lose their last class; viewers and closed drafts are refused", async () => {
    const s = await scenario();
    await s.upload(s.a.card, [s.row(990401), s.row(990403)]);
    await s.upload(s.b.card, [s.row(990403)]);
    const single = (await s.on(s.a.card, "Student 990401")).id;
    const pair = (await s.page("matches")).map((r) => r.id);
    const sql = "select public.post_draft_rows_remove($1, $2::uuid[])";
    expect(await outcome(db, sql, [s.draft, [single]])).toBe("P0001");
    expect(await outcome(db, sql, [s.draft, pair])).toBe("P0001");
    expect(await outcome(db, sql, [s.draft, [randomUUID()]])).toBe("P0001");
    expect(await outcome(db, sql, [s.draft, []])).toBe("P0001");
    expect(await outcome(db, "select public.post_draft_rows_restore($1, $2::uuid[])", [s.draft, pair])).toBe("P0001");

    await s.q("select public.post_draft_row_save($1, $2::jsonb)", [pair[0], JSON.stringify({ hold_reason: "Not paid" })]);
    await s.remove([pair[0]]);
    expect((await s.preview()).totals.held).toBe(0);
    await s.restore([pair[0]]);
    expect((await s.page("holds")).map((r) => [r.id, r.hold_reason])).toEqual([[pair[0], "Not paid"]]);

    await actAs(db, viewer);
    expect(await outcome(db, sql, [s.draft, [pair[0]]])).toBe("42501");
    await asOwner(db);
    await db.query("update public.post_drafts set state = 'released' where id = $1", [s.draft]);
    await actAs(db, poster);
    expect(await outcome(db, sql, [s.draft, [pair[0]]])).toBe("P0001");
  });
});
