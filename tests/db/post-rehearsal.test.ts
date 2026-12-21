// Task 8 rehearsal on the specification's December example, through the real resolver and release:
// one item change makes a new group, a hold leaves the parcel out, and the held learner goes in the top-up.
// Made-up students (IDs from 990100).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { asOwner, createPerson, session, type Actor } from "./helpers";
import { buildDecember, copies, MONTH, postScenario, type Preview } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
});

afterAll(() => db.end());

describe("December rehearsal", () => {
  test("an item change makes a new group, a hold is left out, and the held learner goes in the top-up", async () => {
    const s = await postScenario(db, poster);
    const d = await buildDecember(s);
    await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);

    let p: Preview = await s.preview();
    expect(p.groups.map((x) => x.parcels)).toEqual([149, 2, 24, 14, 1, 1, 1, 1]);

    // One Full Payment learner also gets the starter book: Tray A loses one parcel to a new group.
    await s.choose("990100", [{ action: "add", tute_id: d.grExtra, qty: 1 }]);
    p = await s.preview();
    expect(p.groups).toHaveLength(9);
    expect(p.groups[0].parcels).toBe(148);
    expect(p.totals).toMatchObject({ parcels: 193, books: 409 });

    // Another is held: out of the round, not reserved.
    await q("select public.post_draft_row_save($1, $2::jsonb)", [await s.rowId("990101"), JSON.stringify({ hold_reason: "Address being checked" })]);
    p = await s.preview();
    expect(p.groups[0].parcels).toBe(147);
    expect(p.totals).toMatchObject({ parcels: 192, books: 407, held: 1 });
    expect(p.blockers).toEqual([]);

    // Exactly the copies the pick list asks for are on the shelf.
    for (const t of p.pick) await s.stock(t.tute_id, t.qty);
    const round = (await q("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, randomUUID()]))[0].id;
    const [r] = await s.own(
      `select count(*)::int as parcels,
              count(*) filter (where student_key = 'id:990101')::int as held,
              (select coalesce(sum(qty), 0)::int from public.post_parcel_items i join public.post_parcels pp on pp.id = i.parcel_id where pp.round_id = $1) as books,
              (select coalesce(sum(qty), 0)::int from public.tute_stock_reservations where round_id = $1 and status = 'active') as reserved
         from public.post_parcels where round_id = $1`,
      [round],
    );
    expect(r).toEqual({ parcels: 192, held: 0, books: 407, reserved: 407 });

    // Top-up with the Full Payment list again, hold lifted: only the held learner is due.
    const topUp = (await q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id;
    const list = Array.from({ length: 104 }, (_, i) => s.row(990100 + i));
    const up = (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [topUp, d.fp, JSON.stringify(list)]))[0].id;
    await q("select public.post_draft_apply($1, $2, 0)", [topUp, up]);
    const ids = (await s.own("select id from public.post_draft_rows where draft_id = $1", [topUp])).map((x) => x.id);
    await q("select public.post_draft_rows_confirm($1, $2::uuid[])", [topUp, ids]);
    const t = (await q("select public.post_draft_preview($1) as p", [topUp]))[0].p as Preview;
    expect(t.blockers).toEqual([]);
    expect([t.totals.parcels, t.totals.books, copies(t, d.g[0]), copies(t, d.g[1]), copies(t, d.grExtra)]).toEqual([1, 2, 1, 1, 0]);
    await asOwner(db);
  });
});
