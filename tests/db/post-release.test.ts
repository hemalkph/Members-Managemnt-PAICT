// Speed Post release: one call freezes the parcels, reserves copies by quantity and opens the
// round for packing. Stock moves, voids, cancellation and returns all count copies, not rows.
// Made-up students from 990201.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { labelAll, packAll, trackAll, MONTH, NOV, postScenario, type Preview } from "./post-fixtures";

let db: pg.Client;
let db2: pg.Client;
let poster: Actor;
let mainAdmin: Actor;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  const rows = await q(sql, params);
  await actAs(db, poster);
  return rows;
};

/** A pilot batch with one class, one December guide and stock on the shelf. */
async function pilot(stock: number) {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { cls, card } = await s.newClass("Revision");
  const guide = await s.tute(cls, "Guide");
  if (stock) await s.stock(guide, stock);
  const release = async (p: Preview, request: string = randomUUID(), client: pg.Client = db) =>
    (await client.query("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, request]))
      .rows[0].id as string;
  const releaseSql = "select public.post_draft_release($1, $2, $3, $4)";
  return { ...s, cls, card, guide, release, releaseSql };
}

const sumMoves = async (tute: string, kind: string) =>
  Number((await own("select coalesce(sum(qty), 0) as n from public.tute_stock_moves where tute_id = $1 and kind = $2", [tute, kind]))[0].n);
const held = async (round: string, tute: string) =>
  Number((await own("select coalesce(sum(qty), 0) as n from public.tute_stock_reservations where round_id = $1 and tute_id = $2 and status = 'active'", [round, tute]))[0].n);
const parcelsOf = (round: string) => own("select * from public.post_parcels where round_id = $1 order by number", [round]);

async function packAndHandOver(round: string) {
  await packAll(db, round);
  if ((await parcelsOf(round)).some((p) => p.status === "packed")) await labelAll(db, round);
  await trackAll(db, round);
  return Number((await q("select public.post_round_handover($1, null) as n", [round]))[0].n);
}

beforeAll(async () => {
  db = await session();
  db2 = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  mainAdmin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  await actAs(db2, poster);
});

afterAll(async () => {
  await db.end();
  await db2.end();
});

describe("copies, not rows", () => {
  test("a two-copy line holds 2, posts -2 and a usable return puts 2 back", async () => {
    const s = await pilot(10);
    await s.upload(s.card, [s.row(990201, { sets: 2 })]);
    const round = await s.release(await s.preview());
    const h = await held(round, s.guide);
    expect(await packAndHandOver(round)).toBe(1);
    const out = await sumMoves(s.guide, "post_out");
    // Pressing hand over again commits nothing more.
    expect(Number((await q("select public.post_round_handover($1, null) as n", [round]))[0].n)).toBe(0);
    const [parcel] = await parcelsOf(round);
    await q("select public.post_parcel_set_status($1, 'returned', true)", [parcel.id]);
    expect([h, out, await sumMoves(s.guide, "return_in")]).toEqual([2, -2, 2]);
    expect(await sumMoves(s.guide, "post_out")).toBe(-2);
  });

  test("a damaged return puts nothing back", async () => {
    const s = await pilot(10);
    await s.upload(s.card, [s.row(990202, { sets: 2 })]);
    const round = await s.release(await s.preview());
    await packAndHandOver(round);
    const [parcel] = await parcelsOf(round);
    await q("select public.post_parcel_set_status($1, 'returned', false)", [parcel.id]);
    expect([await sumMoves(s.guide, "post_out"), await sumMoves(s.guide, "return_in")]).toEqual([-2, 0]);
  });

  test("a shortage leaves no round, parcels, holds or moves", async () => {
    const s = await pilot(1);
    await s.upload(s.card, [s.row(990203, { sets: 2 })]);
    const p = await s.preview();
    await expect(s.release(p)).rejects.toThrow(/needs 2, 1 free/);
    const [n] = await own(
      `select (select count(*) from public.post_rounds where batch_id = $1)::int as rounds,
              (select count(*) from public.tute_stock_reservations where tute_id = $2)::int as holds,
              (select count(*) from public.tute_stock_moves where tute_id = $2)::int as moves,
              (select state from public.post_drafts where id = $3) as state`,
      [s.batch, s.guide, s.draft],
    );
    expect(n).toEqual({ rounds: 0, holds: 0, moves: 1, state: "open" });
  });
});

describe("release checks", () => {
  test("pilot flag, blockers, stale revision, deleted card and a retried request", async () => {
    const s = await pilot(10);
    const other = await s.newClass("Theory");
    await s.tute(other.cls, "Theory guide").then((t) => s.stock(t, 10));
    await s.upload(s.card, [s.row(990211), s.row(990212)]);
    await s.upload(other.card, [s.row(990213)]);
    let p = await s.preview();

    await s.own("update public.batches set post_pilot = false where id = $1", [s.batch]);
    expect(await outcome(db, s.releaseSql, [s.draft, p.revision, p.fingerprint, randomUUID()])).toBe("P0001");
    await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);

    expect(await outcome(db, s.releaseSql, [s.draft, p.revision - 1, p.fingerprint, randomUUID()])).toBe("40001");

    // A card deleted after the check changes what would be posted.
    await s.own("delete from public.post_month_lists where card_id = $1", [other.card]);
    await s.own("delete from public.post_cards where id = $1", [other.card]);
    expect(await outcome(db, s.releaseSql, [s.draft, p.revision, p.fingerprint, randomUUID()])).toBe("40001");

    await q("select public.post_draft_row_save($1, $2::jsonb)", [await s.rowId("990211"), JSON.stringify({ address: "No 9, New Road" })]);
    p = await s.preview();
    expect(await outcome(db, s.releaseSql, [s.draft, p.revision, p.fingerprint, randomUUID()])).toBe("P0001");
    await q("select public.post_draft_rows_confirm($1, $2::uuid[])", [s.draft, [await s.rowId("990211")]]);
    p = await s.preview();

    const request = randomUUID();
    const round = await s.release(p, request);
    expect(await s.release(p, request)).toBe(round);
    expect(await outcome(db, s.releaseSql, [s.draft, p.revision, p.fingerprint, randomUUID()])).toBe("P0001");
    const [d] = await s.own("select state, round_id from public.post_drafts where id = $1", [s.draft]);
    expect(d).toEqual({ state: "released", round_id: round });
    expect((await parcelsOf(round)).length).toBe(2);
  });

  test("two releases of one draft at once make one round", async () => {
    const s = await pilot(10);
    await s.upload(s.card, [s.row(990221)]);
    const p = await s.preview();
    const results = await Promise.allSettled([s.release(p), s.release(p, randomUUID(), db2)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [n] = await s.own("select count(*)::int as n from public.post_rounds where draft_id = $1", [s.draft]);
    expect(n.n).toBe(1);
  });

  test("two batches racing for the last copy: one gets it, the other is told", async () => {
    const a = await pilot(1);
    const b = await pilot(0);
    await b.q(`select public.class_month_tute_attach($1, ${MONTH}, $2)`, [b.cls, a.guide]);
    await a.upload(a.card, [a.row(990231)]);
    await b.upload(b.card, [b.row(990232)]);
    const [pa, pb] = [await a.preview(), await b.preview()];
    const results = await Promise.allSettled([a.release(pa), b.release(pb, randomUUID(), db2)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/Not enough stock/);
    const [n] = await own("select coalesce(sum(qty), 0)::int as n from public.tute_stock_reservations where tute_id = $1 and status = 'active'", [a.guide]);
    expect(n.n).toBe(1);
  });
});

describe("the released round", () => {
  test("parcels keep tray order and snapshots; copies reconcile by title before and after a void; cancel releases the rest", async () => {
    const s = await pilot(20);
    const practice = await s.tute(s.cls, "Practice");
    await s.stock(practice, 20);
    await s.upload(s.card, [
      s.row(990241, { city: "Galle", phone1: "0771234567", description: "27R - 1" }),
      s.row(990242),
      s.row(990243),
      s.row(990244, { sets: 2 }),
    ]);
    const p = await s.preview();
    const round = await s.release(p);

    const parcels = await parcelsOf(round);
    expect(parcels.map((x) => [x.tray, x.slot, x.handling])).toEqual([
      [1, 1, "bulk"],
      [1, 2, "bulk"],
      [1, 3, "bulk"],
      [2, 1, "special"],
    ]);
    expect(parcels[0]).toMatchObject({ full_name: "Student 990241", city: "Galle", phone1: "0771234567", reference: "27R - 1" });
    expect(parcels[0].group_key).toBe(parcels[1].group_key);

    const byTitle = async () =>
      Object.fromEntries(
        (await own(
          `select pi.tute_id, sum(pi.qty)::int as n from public.post_parcel_items pi
             join public.post_parcels pp on pp.id = pi.parcel_id where pp.round_id = $1 and pi.active group by 1`,
          [round],
        )).map((r) => [r.tute_id, r.n]),
      );
    const pick = Object.fromEntries(p.pick.map((t) => [t.tute_id, t.qty]));
    expect(await byTitle()).toEqual(pick);
    expect([await held(round, s.guide), await held(round, practice)]).toEqual([pick[s.guide], pick[practice]]);

    await q("select public.post_parcel_void($1)", [parcels[3].id]);
    expect(await byTitle()).toEqual({ [s.guide]: 3, [practice]: 3 });
    expect([await held(round, s.guide), await held(round, practice)]).toEqual([3, 3]);

    // The old builder can't bypass review on a pilot batch.
    expect(await outcome(db, `select public.post_round_build($1, ${MONTH}, 'top_up')`, [s.batch])).toBe("P0001");

    await q("select public.post_round_cancel($1)", [round]);
    expect([await held(round, s.guide), await held(round, practice)]).toEqual([0, 0]);
  });

  test("a November kit sent in December leaves the December set out of the next top-up", async () => {
    const s = await pilot(10);
    const novGuide = await s.tute(s.cls, "November guide", [NOV]);
    await s.stock(novGuide, 10);
    await s.upload(s.card, [s.row(990251)]);
    await s.choose("990251", [{ action: "only", tute_id: novGuide, month: s.nov, qty: 1 }]);
    await s.release(await s.preview());
    const [o] = await own("select count(*)::int as n from public.post_omissions where student_key = 'id:990251' and tute_id = $1", [s.guide]);
    expect(o.n).toBe(1);

    const topUp = (await q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id;
    const up = (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [topUp, s.card, JSON.stringify([s.row(990251)])]))[0].id;
    await q("select public.post_draft_apply($1, $2, 0)", [topUp, up]);
    const ids = (await own("select id from public.post_draft_rows where draft_id = $1", [topUp])).map((r) => r.id);
    await q("select public.post_draft_rows_confirm($1, $2::uuid[])", [topUp, ids]);
    const p = (await q("select public.post_draft_preview($1) as p", [topUp]))[0].p as Preview;
    expect([p.totals.parcels, p.totals.books]).toEqual([0, 0]);
  });
});

describe("removing a top-up", () => {
  const remove = "select public.post_top_up_remove($1)";
  const shown = async (batch: string) =>
    (await q(`select public.post_draft_overview($1, ${MONTH}) -> 'draft' as d`, [batch]))[0].d as { id: string; state: string };

  test("an empty top-up goes, the released round shows again and another top-up can start", async () => {
    const s = await pilot(10);
    await s.upload(s.card, [s.row(990261)]);
    expect(await outcome(db, remove, [s.draft])).toBe("P0001");
    const round = await s.release(await s.preview());
    expect(await outcome(db, remove, [s.draft])).toBe("P0001");

    const open = async () => (await q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id as string;
    const topUp = await open();
    expect((await shown(s.batch)).id).toBe(topUp);
    await q(remove, [topUp]);
    expect(await shown(s.batch)).toMatchObject({ id: s.draft, state: "released" });
    expect((await parcelsOf(round)).map((p) => p.status)).toEqual(["planned"]);
    expect(await outcome(db, remove, [topUp])).toBe("P0001");
    const stage = "select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id";
    expect(await outcome(db, stage, [topUp, s.card, JSON.stringify([s.row(990262)])])).toBe("P0001");
    const [log] = await own("select count(*)::int as n from public.activity_log where action = 'post.top_up_removed' and entity_id = $1", [topUp]);
    expect(log.n).toBe(1);

    // One with students stays, and so does one opened by someone who can only look.
    const next = await open();
    expect(next).not.toBe(topUp);
    await asOwner(db);
    const viewerId = await createPerson(db, { pageAccess: { post: "view" } });
    const viewer: Actor = { kind: "user", id: viewerId, aal: "aal2" };
    await actAs(db, viewer);
    expect(await outcome(db, remove, [next])).toBe("42501");
    await actAs(db, poster);
    const up = (await q(stage, [next, s.card, JSON.stringify([s.row(990262)])]))[0].id;
    await q("select public.post_draft_apply($1, $2, 0)", [next, up]);
    expect(await outcome(db, remove, [next])).toBe("P0001");
    expect(await shown(s.batch)).toMatchObject({ id: next, state: "open" });
  });
});

describe("without Tute stock", () => {
  const link = async (on: boolean) => {
    await actAs(db, mainAdmin);
    await q("select public.post_stock_link_set($1)", [on]);
    await actAs(db, poster);
  };
  afterEach(() => link(true));

  const traces = async (round: string, tute: string) =>
    (
      await own(
        `select (select count(*) from public.tute_stock_reservations where round_id = $1)::int as holds,
                (select count(*) from public.tute_stock_moves where tute_id = $2 and kind <> 'opening_stock')::int as moves,
                (select uses_stock from public.post_rounds where id = $1) as linked`,
        [round, tute],
      )
    )[0];

  test("only a main admin with two-step sign-in changes the switch, and each change is logged once", async () => {
    const set = "select public.post_stock_link_set($1)";
    for (const who of [poster, { ...mainAdmin, aal: "aal1" } as Actor, { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" } as Actor]) {
      await actAs(db, who);
      expect(await outcome(db, set, [false])).toBe("42501");
    }
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select public.post_stock_link()")).toBe("42501");
    await actAs(db, mainAdmin);
    expect(await outcome(db, set, [null])).toBe("P0001");
    const logged = async () => (await own("select count(*)::int as n from public.activity_log where action = 'post.stock_link'"))[0].n;
    const before = await logged();
    await link(false);
    await link(false);
    expect((await q("select public.post_stock_link() as on"))[0].on).toBe(false);
    expect(await logged()).toBe(before + 1);
  });

  test("an empty shelf stops nothing, and no copies are held, taken out or put back", async () => {
    const s = await pilot(1);
    await s.upload(s.card, [s.row(990261, { sets: 2 }), s.row(990262)]);
    const p = await s.preview();
    await expect(s.release(p)).rejects.toThrow(/Not enough stock/);
    await link(false);
    const round = await s.release(p);
    // Linking again halfway doesn't change a round that is already out.
    await link(true);
    expect(await packAndHandOver(round)).toBe(2);
    const [parcel] = await parcelsOf(round);
    await q("select public.post_parcel_set_status($1, 'returned', true)", [parcel.id]);
    expect(await traces(round, s.guide)).toEqual({ holds: 0, moves: 0, linked: false });
    // The student whose parcel came back can still be sent it again; the other one can't.
    const active = await own("select i.student_key from public.post_parcel_items i join public.post_parcels p on p.id = i.parcel_id where p.round_id = $1 and i.active", [round]);
    expect(active).toHaveLength(1);
  });

  test("a round released while linked still takes its copies out after the switch goes off", async () => {
    const s = await pilot(5);
    await s.upload(s.card, [s.row(990263, { sets: 2 })]);
    const round = await s.release(await s.preview());
    await link(false);
    await packAndHandOver(round);
    expect([await sumMoves(s.guide, "post_out"), await held(round, s.guide)]).toEqual([-2, 0]);
  });

  test("taking a parcel out and cancelling work with nothing held", async () => {
    const s = await pilot(0);
    await s.upload(s.card, [s.row(990264), s.row(990265)]);
    await link(false);
    const round = await s.release(await s.preview());
    await q("select public.post_parcel_void($1)", [(await parcelsOf(round))[0].id]);
    await q("select public.post_round_cancel($1)", [round]);
    expect(await traces(round, s.guide)).toEqual({ holds: 0, moves: 0, linked: false });
  });
});
