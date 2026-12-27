// The posting sheet: labels are marked on per line, the round is stamped without tracking numbers, the stamp can be
// taken back for ten minutes, and numbers are added afterwards. Made-up students from 990601.
import { randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { LAYOUT, labelAll, packAll, packTray, postScenario, trackAll } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let poster2: Actor;
let viewer: Actor;
let packer: Actor;
let labeller: Actor;

const id = (a: Actor) => (a.kind === "user" ? a.id : "");
const number13 = () => `BA${String(randomInt(1e9)).padStart(9, "0")}LK`;

beforeAll(async () => {
  db = await session();
  const person = async (pageAccess: NonNullable<Parameters<typeof createPerson>[1]>["pageAccess"]): Promise<Actor> => ({ kind: "user", id: await createPerson(db, { pageAccess }), aal: "aal2" });
  poster = await person({ post: "edit", tutes: "edit", fee_reminders: "edit" });
  poster2 = await person({ post: "edit" });
  viewer = await person({ post: "view" });
  packer = await person({ post_pack: "edit" });
  labeller = await person({ post_label: "edit" });
});

afterAll(() => db.end());

/** A released round: four identical parcels in tray 1 and one double set on its own in tray 2. */
async function released() {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { card, cls } = await s.newClass("Revision");
  const guide = await s.tute(cls, "Guide");
  await s.stock(guide, 20);
  await s.upload(card, [
    ...Array.from({ length: 4 }, (_, i) => s.row(990601 + i, { phone1: "0771234567" })),
    s.row(990610, { sets: 2 }),
  ]);
  const p = await s.preview();
  const round = (await s.q("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, randomUUID()]))[0].id as string;
  await s.q("select public.post_round_assign($1, $2, 'pack', true)", [round, id(packer)]);
  await s.q("select public.post_round_assign($1, $2, 'label', true)", [round, id(labeller)]);
  const parcels = () => s.own("select * from public.post_parcels where round_id = $1 order by tray, slot", [round]);
  const onHand = async () => Number((await s.own("select coalesce(sum(qty), 0) as n from public.tute_stock_moves where tute_id = $1", [guide]))[0].n);
  const print = async (ids: string[], reason: string | null = null) =>
    (await s.q("select public.post_label_job_create($1, 'selected', null, $2::uuid[], 'mixed', $3::jsonb, 1, false, false, 1, $4, null) as id", [round, ids, JSON.stringify(LAYOUT), reason]))[0].id;
  return { ...s, cls, guide, round, parcels, onHand, print };
}

/** Packed and labelled, ready for the stamp. */
async function ready() {
  const s = await released();
  await packAll(db, s.round);
  await labelAll(db, s.round);
  return s;
}

const STAMP = "select public.post_round_handover($1, null) as n";
const UNSTAMP = "select public.post_round_handover_undo($1) as n";
const NUMBER = "select public.post_parcel_set_tracking($1, $2)";
const LABELS_ON = "select public.post_labels_on($1, $2::integer[], $3) as n";

test("the migration runs twice and keeps the numbers", async () => {
  const s = await ready();
  const [p] = await s.parcels();
  const code = number13();
  await s.q(NUMBER, [p.id, code]);
  await asOwner(db);
  const sql = readFileSync("supabase/migrations/20270219000129_post_numbers_after_handover.sql", "utf8");
  for (let i = 0; i < 2; i++) await db.query(sql);
  await actAs(db, poster);
  expect((await s.parcels())[0].tracking_no).toBe(code);
});

describe("stamping the sheet", () => {
  test("a round is posted without numbers, but not with an unpacked parcel or an old label", async () => {
    const s = await released();
    await packTray(db, s.round, 1, 3);
    expect(await outcome(db, STAMP, [s.round])).toBe("P0001");
    await packAll(db, s.round);
    expect(await outcome(db, STAMP, [s.round])).toBe("P0001");
    await labelAll(db, s.round);
    const [p] = await s.parcels();
    await s.own("update public.post_parcels set label_rev = label_rev + 1 where id = $1", [p.id]);
    expect(await outcome(db, STAMP, [s.round])).toBe("P0001");
    await s.own("update public.post_parcels set label_rev = label_rev - 1 where id = $1", [p.id]);
    await actAs(db, labeller);
    expect(await outcome(db, STAMP, [s.round])).toBe("42501");
    await actAs(db, poster);
    expect((await s.q(STAMP, [s.round]))[0].n).toBe(5);
    expect(await s.onHand()).toBe(14);
  });

  test("the receipt total can be written after the stamp", async () => {
    const s = await ready();
    await s.q(STAMP, [s.round]);
    expect((await s.q("select public.post_round_handover($1, 1250.50) as n", [s.round]))[0].n).toBe(0);
    await s.q(STAMP, [s.round]);
    const [r] = await s.own("select status, receipt_total from public.post_rounds where id = $1", [s.round]);
    expect([r.status, Number(r.receipt_total)]).toEqual(["handed_over", 1250.5]);
    expect(await s.onHand()).toBe(14);
  });

  test("undo puts the round, its parcels and the shelf back, and the stamp works again", async () => {
    const s = await ready();
    await s.q("select public.post_round_handover($1, 900) as n", [s.round]);
    expect((await s.q(UNSTAMP, [s.round]))[0].n).toBe(5);
    expect((await s.q(UNSTAMP, [s.round]))[0].n).toBe(0);
    const [r] = await s.own("select status, receipt_total, handed_over_by, handed_over_at from public.post_rounds where id = $1", [s.round]);
    expect(r).toEqual({ status: "packing", receipt_total: null, handed_over_by: null, handed_over_at: null });
    expect((await s.parcels()).every((p) => p.status === "packed")).toBe(true);
    expect(await s.onHand()).toBe(20);
    expect((await s.own("select distinct status from public.tute_stock_reservations where round_id = $1", [s.round])).map((x) => x.status)).toEqual(["active"]);
    // Nothing is given to the class while the parcels are back in the room.
    const [given] = await s.own("select coalesce(sum(-qty), 0)::int as n from public.tute_stock_moves where tute_id = $1 and kind = 'post_out' and class_id = $2", [s.guide, s.cls]);
    expect(given.n).toBe(0);
    expect((await s.q(STAMP, [s.round]))[0].n).toBe(5);
    expect(await s.onHand()).toBe(14);
  });

  test("only the person who stamped it can undo, within ten minutes and before any number is added", async () => {
    const s = await ready();
    await s.q(STAMP, [s.round]);
    await actAs(db, poster2);
    expect(await outcome(db, UNSTAMP, [s.round])).toBe("P0001");
    await actAs(db, packer);
    expect(await outcome(db, UNSTAMP, [s.round])).toBe("42501");
    await s.own("update public.post_rounds set handed_over_at = now() - interval '11 minutes' where id = $1", [s.round]);
    expect(await outcome(db, UNSTAMP, [s.round])).toBe("P0001");
    await s.own("update public.post_rounds set handed_over_at = now() where id = $1", [s.round]);
    const [p] = await s.parcels();
    await s.q(NUMBER, [p.id, number13()]);
    expect(await outcome(db, UNSTAMP, [s.round])).toBe("P0001");
  });

  test("a number scanned before the stamp does not stop the undo and stays on its parcel", async () => {
    const s = await ready();
    const [p] = await s.parcels();
    const code = number13();
    await s.q(NUMBER, [p.id, code]);
    await s.q(STAMP, [s.round]);
    expect((await s.q(UNSTAMP, [s.round]))[0].n).toBe(5);
    expect((await s.parcels())[0]).toMatchObject({ status: "packed", tracking_no: code });
  });
});

describe("tracking numbers", () => {
  test("a number is added after the stamp by a coordinator or this round's label person, nobody else", async () => {
    const s = await ready();
    const [a, b] = await s.parcels();
    await s.q(STAMP, [s.round]);
    await actAs(db, packer);
    expect(await outcome(db, NUMBER, [a.id, number13()])).toBe("42501");
    await actAs(db, viewer);
    expect(await outcome(db, NUMBER, [a.id, number13()])).toBe("42501");
    await actAs(db, labeller);
    await db.query(NUMBER, [a.id, number13()]);
    await actAs(db, poster);
    await s.q("select public.post_parcel_set_status($1, 'delivered')", [b.id]);
    await s.q(NUMBER, [b.id, " ba 123 456 789 lk "]);
    expect((await s.parcels())[1].tracking_no).toBe("BA123456789LK");
    await s.q("select public.post_parcel_set_status($1, 'returned')", [b.id]);
    expect(await outcome(db, NUMBER, [b.id, number13()])).toBe("P0001");
    await s.own("update public.post_parcels set tracking_no = null where id = $1", [b.id]);
  });

  test("only 13 characters or a 6 digit reference are numbers", async () => {
    const s = await ready();
    const [p] = await s.parcels();
    for (const bad of ["BA12345678LK", "BA1234567890LK", "12345", "1234567", "B1123456789LK", "BA-123456-LK"]) {
      expect(await outcome(db, NUMBER, [p.id, bad])).toBe("P0001");
    }
    await s.q(NUMBER, [p.id, "004512"]);
    await s.q(NUMBER, [p.id, ""]);
    expect((await s.parcels())[0].tracking_no).toBeNull();
  });

  test("a 13 character number is used once ever; a 6 digit one once in a round", async () => {
    const one = await ready();
    const code = number13();
    const [a, b] = await one.parcels();
    await one.q(NUMBER, [a.id, code]);
    expect(await outcome(db, NUMBER, [b.id, code])).toBe("P0001");
    await one.q(NUMBER, [b.id, "771200"]);
    expect(await outcome(db, NUMBER, [a.id, "771200"])).toBe("P0001");

    const two = await ready();
    const [c] = await two.parcels();
    expect(await outcome(db, NUMBER, [c.id, code])).toBe("P0001");
    await two.q(NUMBER, [c.id, "771200"]);
    expect((await two.parcels())[0].tracking_no).toBe("771200");
  });

  test("correcting a number asks for its WhatsApp message again; saving the same one does not", async () => {
    const s = await ready();
    const [p] = await s.parcels();
    const code = number13();
    await s.q(STAMP, [s.round]);
    await s.q(NUMBER, [p.id, code]);
    await s.q("select public.post_parcel_whatsapp_sent($1)", [p.id]);
    await s.q(NUMBER, [p.id, code]);
    expect((await s.parcels())[0].wa_sent_at).not.toBeNull();
    await s.q(NUMBER, [p.id, number13()]);
    expect((await s.parcels())[0].wa_sent_at).toBeNull();
  });

  test("the label person keeps the round in their list until every number is in", async () => {
    const s = await ready();
    const mine = async (who: Actor) => {
      await actAs(db, who);
      const rows = (await db.query("select public.post_my_rounds() as r")).rows[0].r as { id: string }[];
      await actAs(db, poster);
      return rows.some((r) => r.id === s.round);
    };
    await s.q(STAMP, [s.round]);
    expect([await mine(labeller), await mine(packer)]).toEqual([true, false]);
    for (const p of await s.parcels()) await s.q(NUMBER, [p.id, number13()]);
    expect(await mine(labeller)).toBe(false);
  });
});

describe("labels are on", () => {
  type Labels = { layout: Record<string, unknown> | null; parcels: { id: string; sent: boolean }[] };
  const labels = async (round: string) => (await db.query("select public.post_round_labels($1) as l", [round])).rows[0].l as Labels;

  test("one press records printed and stuck on, only for labels that were printed as they are now", async () => {
    const s = await released();
    await packTray(db, s.round, 1, 3);
    await actAs(db, labeller);
    expect(await outcome(db, LABELS_ON, [s.round, [1], true])).toBe("P0001");
    await actAs(db, poster);
    await packAll(db, s.round);
    const all = await s.parcels();
    const tray1 = all.filter((p) => p.tray === 1).map((p) => p.id);
    expect((await labels(s.round)).layout).toBeNull();
    expect(await outcome(db, LABELS_ON, [s.round, [1], true])).toBe("40001");

    await s.print(tray1);
    const after = await labels(s.round);
    expect(after.parcels.map((p) => p.sent)).toEqual([true, true, true, true, false]);
    expect(after.layout).toMatchObject({ cols: 4, rows: 4 });

    // One address changes after printing: only that label has to be printed again.
    await s.own("update public.post_parcels set label_rev = label_rev + 1 where id = $1", [tray1[0]]);
    expect(await outcome(db, LABELS_ON, [s.round, [1], true])).toBe("40001");
    await s.print([tray1[0]]);
    await actAs(db, labeller);
    expect((await db.query(LABELS_ON, [s.round, [1], true])).rows[0].n).toBe(4);
    expect((await db.query(LABELS_ON, [s.round, [1], true])).rows[0].n).toBe(0);
    await actAs(db, poster);
    const done = (await s.parcels()).filter((p) => p.tray === 1);
    expect(done.every((p) => p.applied_rev === p.label_rev && p.printed_rev === p.label_rev)).toBe(true);
    // Printed before, so printing again needs a reason.
    expect(await outcome(db, "select public.post_label_job_create($1, 'selected', null, $2::uuid[], 'mixed', $3::jsonb, 1, false, false, 1, null, null)", [s.round, [tray1[1]], JSON.stringify(LAYOUT)])).toBe("P0001");
    await s.print([tray1[1]], "Smudged");
  });

  test("it can be taken back until a number is on, and only by label staff while packing", async () => {
    const s = await ready();
    await actAs(db, packer);
    expect(await outcome(db, LABELS_ON, [s.round, [1], false])).toBe("42501");
    await actAs(db, poster);
    expect((await s.q(LABELS_ON, [s.round, [1], false]))[0].n).toBe(4);
    expect((await s.parcels()).map((p) => p.applied_rev)).toEqual([null, null, null, null, 1]);
    await s.q(LABELS_ON, [s.round, [1], true]);
    await trackAll(db, s.round);
    expect(await outcome(db, LABELS_ON, [s.round, [1], false])).toBe("P0001");
    await s.q(STAMP, [s.round]);
    expect(await outcome(db, LABELS_ON, [s.round, [1], true])).toBe("P0001");
  });

  test("the sheet names each line by its classes and counts its labels, without any student", async () => {
    const s = await ready();
    await actAs(db, packer);
    const { rows } = await db.query("select public.post_packing_summary($1) as s", [s.round]);
    await actAs(db, poster);
    const [t] = rows[0].s.trays;
    expect(t).toMatchObject({ total: 4, packed: 4, labelled: 4, numbers: 0 });
    expect(t.items[0]).toMatchObject({ name: expect.stringContaining("Guide"), code: expect.any(String) });
    expect(t.classes).toEqual([{ name: expect.stringContaining("Revision"), parcels: 4 }]);
    expect(JSON.stringify(rows[0].s)).not.toMatch(/Student 9906|Test Road|077/);
  });
});
