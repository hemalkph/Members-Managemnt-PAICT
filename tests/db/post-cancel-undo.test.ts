// Undo for a cancelled round: everything comes back as it was, and nobody gets the same tutes twice.
// Made-up students from 990701, without Student IDs, as the LMS lists come.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { labelAll, MONTH, packTray, postScenario, type Preview, type Row } from "./post-fixtures";

const CANCEL = "select public.post_round_cancel($1)";
const UNDO = "select public.post_round_cancel_undo($1) as n";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;
let packer: Actor;

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  for (let i = 0; i < 2; i++) await db.query(readFileSync("supabase/migrations/20270226000136_post_round_cancel_undo.sql", "utf8"));
  const person = async (pageAccess: NonNullable<Parameters<typeof createPerson>[1]>["pageAccess"]): Promise<Actor> => ({ kind: "user", id: await createPerson(db, { pageAccess }), aal: "aal2" });
  poster = await person({ post: "edit", tutes: "edit", fee_reminders: "edit" });
  viewer = await person({ post: "view" });
  packer = await person({ post_pack: "edit" });
});
beforeEach(() => actAs(db, poster));
afterAll(async () => {
  await asOwner(db);
  await db.query("update public.app_settings set post_uses_stock = true where id");
  await db.end();
});

/** Round 1 with five identical parcels, held on the shelf unless `linked` is off. */
async function round1({ linked = true, shelf = 20 } = {}) {
  await asOwner(db);
  await db.query("update public.app_settings set post_uses_stock = $1 where id", [linked]);
  await actAs(db, poster);
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { cls, card } = await s.newClass("Revision");
  const guide = await s.tute(cls, "Guide");
  const paper = await s.tute(cls, "Paper");
  for (const t of [guide, paper]) await s.stock(t, shelf);
  const student = (n: number, over: Row = {}) => s.row(n, { stable_key: null, mobile1: `0770${n}`, phone1: `0770${n}`, ...over });
  const students = [990701, 990702, 990703, 990704, 990705].map((n) => student(n));
  const previewOf = async (draft: string) => (await s.q("select public.post_draft_preview($1) as p", [draft]))[0].p as Preview & { totals: { done: number } };
  const add = async (draft: string, rows: Row[]) => {
    const up = (await s.q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [draft, card, JSON.stringify(rows)]))[0].id;
    await s.q("select public.post_draft_apply($1, $2, $3)", [draft, up, (await previewOf(draft)).revision]);
    await s.q("select public.post_draft_confirm_clean($1)", [draft]);
  };
  const release = async (draft: string) => {
    const p = await previewOf(draft);
    return (await s.q("select public.post_draft_release($1, $2, $3, $4) as id", [draft, p.revision, p.fingerprint, randomUUID()]))[0].id as string;
  };
  const open = async (kind = "main") => (await s.q(`select public.post_draft_open($1, ${MONTH}, $2) as id`, [s.batch, kind]))[0].id as string;
  /** Everything the database knows about a round, in one value to compare. */
  const all = async (round: string) =>
    (
      await s.own(
        `select jsonb_build_object(
           'round', (select to_jsonb(r) from public.post_rounds r where r.id = $1),
           'parcels', (select jsonb_agg(to_jsonb(p) order by p.id) from public.post_parcels p where p.round_id = $1),
           'items', (select jsonb_agg(to_jsonb(i) order by i.id) from public.post_parcel_items i join public.post_parcels p on p.id = i.parcel_id where p.round_id = $1),
           'held', (select jsonb_agg(to_jsonb(t) order by t.id) from public.tute_stock_reservations t where t.round_id = $1),
           'left_out', (select jsonb_agg(to_jsonb(o) - 'created_at' order by o.student_key, o.tute_id) from public.post_omissions o
                         where o.draft_id = (select draft_id from public.post_rounds where id = $1)),
           'list', (select jsonb_agg(l.full_name order by l.full_name) from public.post_list_students l where l.card_id = $2)) as x`,
        [round, card],
      )
    )[0].x as Record<string, unknown>;
  /** The most copies of one tute any student was sent this month, over every round. */
  const most = async () =>
    (
      await s.own(
        `select max(n)::int as n from (select sum(i.qty) as n from public.post_parcel_items i join public.post_parcels p on p.id = i.parcel_id
           join public.post_rounds r on r.id = p.round_id where r.batch_id = $1 and i.active group by p.full_name, i.tute_id) x`,
        [s.batch],
      )
    )[0].n as number;
  const tabs = async () => (await s.q(`select public.post_month_rounds($1, ${MONTH}) as r`, [s.batch]))[0].r.rounds.map((r: Row) => [r.round_no, r.status]);
  return { ...s, cls, card, guide, paper, student, students, previewOf, add, release, open, all, most, tabs };
}

describe("undo for a cancelled round", () => {
  test("everything comes back as it was, and pressing twice changes nothing more", async () => {
    const s = await round1();
    await s.add(s.draft, s.students);
    // The first student doesn't get the paper.
    const first = (await s.own("select id from public.post_draft_rows where draft_id = $1 and source ->> 'name' = 'Student 990701'", [s.draft]))[0].id;
    await s.q("select public.post_draft_choice_save($1, $2::jsonb)", [first, JSON.stringify([{ action: "exclude", tute_id: s.paper }])]);
    const round = await s.release(s.draft);
    // One parcel taken out, a pile half packed, and the one on its own packed, labelled and with a tracking number.
    const parcels = await s.own("select id, tray, status from public.post_parcels where round_id = $1 order by tray, slot", [round]);
    const bulk = parcels.find((p) => parcels.filter((x) => x.tray === p.tray).length > 1)!.tray;
    const [out] = parcels.filter((p) => p.tray === bulk);
    await s.q("select public.post_parcel_void($1)", [out.id]);
    await packTray(db, round, bulk, 2);
    const single = parcels.find((p) => p.tray !== bulk)!;
    await packTray(db, round, single.tray);
    await labelAll(db, round);
    await s.q("select public.post_parcel_set_tracking($1, 'EP990701001LK')", [single.id]);

    const before = await s.all(round);
    expect(before.left_out).toHaveLength(1);
    expect((before.parcels as { status: string }[]).map((p) => p.status).sort()).toEqual(["packed", "packed", "packed", "planned", "void"]);
    await s.q(CANCEL, [round]);
    expect(await s.tabs()).toEqual([[1, "cancelled"]]);
    expect(await s.all(round)).not.toEqual(before);

    expect((await s.q(UNDO, [round]))[0].n).toBe(4);
    expect(await s.all(round)).toEqual(before);
    expect(await s.tabs()).toEqual([[1, "packing"]]);
    expect((await s.q(UNDO, [round]))[0].n).toBe(0);
    expect(await s.all(round)).toEqual(before);
    expect((await s.own("select status from public.post_parcels where id = $1", [out.id]))[0].status).toBe("void");

    // Cancelling and undoing again works the same way.
    await s.q(CANCEL, [round]);
    await s.q(UNDO, [round]);
    expect(await s.all(round)).toEqual(before);
  });

  test("a list added after the cancel knows the students again: only the new one gets a parcel", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const round = await s.release(s.draft);
    await s.q(CANCEL, [round]);
    const two = await s.open();
    await s.add(two, [...s.students, s.student(990706)]);
    const old = await s.previewOf(two);
    expect(old.totals.parcels).toBe(6);

    await s.q(UNDO, [round]);
    const now = await s.previewOf(two);
    expect(now.totals).toMatchObject({ parcels: 1, done: 5 });
    expect(now.blockers).toEqual([]);
    // What was on the screen before the undo can't be released.
    expect(await outcome(db, "select public.post_draft_release($1, $2, $3, $4)", [two, old.revision, old.fingerprint, randomUUID()])).toBe("40001");
    expect((await s.all(round)).list).toEqual([990701, 990702, 990703, 990704, 990705, 990706].map((n) => `Student ${n}`));
    await s.release(two);
    expect(await s.most()).toBe(1);
    expect(await s.tabs()).toEqual([[1, "packing"], [2, "packing"]]);
  });

  test("the round being prepared can still be removed, and the class keeps its list", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const round = await s.release(s.draft);
    const before = await s.all(round);
    await s.q(CANCEL, [round]);
    const two = await s.open();
    await s.add(two, s.students);
    await s.q(UNDO, [round]);
    await s.q("select public.post_top_up_remove($1)", [two]);
    expect(await s.all(round)).toEqual(before);
  });

  test("refused while another round has the same tutes for the same students, until that one is cancelled", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    await s.q(CANCEL, [one]);
    const draft = await s.open();
    await s.add(draft, [s.students[0], s.student(990702, { name: "STUDENT  990702", mobile1: "+94 770 990702" }), s.student(990706)]);
    const two = await s.release(draft);

    const now = await s.all(one);
    await expect(s.q(UNDO, [one])).rejects.toThrow("2 students of this round have the same tutes in round 2. Cancel round 2 first, so nobody gets them twice.");
    expect(await s.all(one)).toEqual(now);

    await s.q(CANCEL, [two]);
    await s.q(UNDO, [one]);
    // And the other way round.
    await expect(s.q(UNDO, [two])).rejects.toThrow("2 students of this round have the same tutes in round 1.");
    expect(await s.most()).toBe(1);
  });

  test("a posted round is not told to be cancelled", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    await s.q(CANCEL, [one]);
    const draft = await s.open();
    await s.add(draft, [s.students[0]]);
    const two = await s.release(draft);
    await packTray(db, two, 1);
    await labelAll(db, two);
    await s.q("select public.post_round_handover($1, null)", [two]);
    await expect(s.q(UNDO, [one])).rejects.toThrow("1 student of this round has the same tutes in round 2. It is posted already, so this round can't come back.");
  });

  test("another round with other students does not stop it", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    const before = await s.all(one);
    await s.q(CANCEL, [one]);
    const draft = await s.open();
    await s.add(draft, [s.student(990706)]);
    await s.release(draft);
    await s.q(UNDO, [one]);
    expect({ ...(await s.all(one)), list: null }).toEqual({ ...before, list: null });
    expect((await s.all(one)).list).toHaveLength(6);
  });

  test("held copies must still be free", async () => {
    const s = await round1({ shelf: 6 });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    await s.q(CANCEL, [one]);
    const draft = await s.open();
    await s.add(draft, [s.student(990706), s.student(990707)]);
    await s.release(draft);
    const now = await s.all(one);
    await expect(s.q(UNDO, [one])).rejects.toThrow(/Not enough stock to bring it back: .* needs 5, 4 free/);
    expect(await s.all(one)).toEqual(now);
    for (const t of [s.guide, s.paper]) await s.stock(t, 1);
    expect((await s.q(UNDO, [one]))[0].n).toBe(5);
  });

  test("a tracking number that is on another parcel now is not taken from it", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    await packTray(db, one, 1);
    await labelAll(db, one);
    const [p] = await s.own("select id from public.post_parcels where round_id = $1 order by slot", [one]);
    await s.q("select public.post_parcel_set_tracking($1, 'EP990701002LK')", [p.id]);
    await s.q(CANCEL, [one]);
    const draft = await s.open();
    await s.add(draft, [s.student(990706)]);
    const two = await s.release(draft);
    await s.own("update public.post_parcels set tracking_no = 'EP990701002LK' where round_id = $1", [two]);
    const now = await s.all(one);
    await expect(s.q(UNDO, [one])).rejects.toThrow("A tracking number of this round is on another parcel now.");
    expect(await s.all(one)).toEqual(now);
  });

  test("only for people who can cancel, and only for a cancelled round", async () => {
    const s = await round1({ linked: false });
    await s.add(s.draft, s.students);
    const one = await s.release(s.draft);
    await s.q("select public.post_round_assign($1, $2, 'pack', true)", [one, packer.kind === "user" ? packer.id : ""]);
    await s.q(CANCEL, [one]);
    for (const [who, tabs] of [[viewer, [[1, "cancelled"]]], [packer, []]] as const) {
      await actAs(db, who);
      expect(await outcome(db, UNDO, [one])).toBe("42501");
      expect(await s.tabs()).toEqual(tabs);
    }
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, UNDO, [one])).toBe("42501");
    await actAs(db, poster);
    expect(await outcome(db, UNDO, [randomUUID()])).toBe("P0001");
    // Cancelled before there was an Undo.
    await s.own("update public.post_rounds set cancelled_at = null, cancel_undo = null where id = $1", [one]);
    expect(await outcome(db, UNDO, [one])).toBe("P0001");
    expect(await s.tabs()).toEqual([]);
  });
});
