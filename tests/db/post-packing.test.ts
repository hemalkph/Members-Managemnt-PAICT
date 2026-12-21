// Packing station: tray counts save once per request, stale and over-limit saves are refused, undo stops once
// labels are on, and each duty (packer, label staff, viewer) reaches only its own work on its assigned round.
// Made-up students from 990501.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { LAYOUT, labelAll, packTray, postScenario, summary, trackAll } from "./post-fixtures";

let db: pg.Client;
let db2: pg.Client;
let poster: Actor;
let viewer: Actor;
let packer: Actor;
let packer2: Actor;
let labeller: Actor;
let postViewAdmin: Actor;

const id = (a: Actor) => (a.kind === "user" ? a.id : "");

beforeAll(async () => {
  db = await session();
  db2 = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
  packer = { kind: "user", id: await createPerson(db, { pageAccess: { post_pack: "edit" } }), aal: "aal2" };
  packer2 = { kind: "user", id: await createPerson(db, { pageAccess: { post_pack: "edit" } }), aal: "aal2" };
  labeller = { kind: "user", id: await createPerson(db, { pageAccess: { post_label: "edit" } }), aal: "aal2" };
  // An admin who can look at Speed Post but was never given a packing job.
  postViewAdmin = { kind: "user", id: await createPerson(db, { admin: true, pageAccess: { post: "view" } }), aal: "aal2" };
});

afterAll(async () => {
  await db.end();
  await db2.end();
});

/** A released pilot round: 15 identical parcels in tray 1 and one double set on its own (tray 2). */
async function released() {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { card, cls } = await s.newClass("Revision");
  const guide = await s.tute(cls, "Guide");
  await s.stock(guide, 40);
  await s.upload(card, [
    ...Array.from({ length: 15 }, (_, i) => s.row(990501 + i, { phone1: "0771234567", description: `27GR-${100 + i}` })),
    s.row(990520, { sets: 2, description: "27GR-200" }),
  ]);
  const p = await s.preview();
  const round = (await s.q("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, randomUUID()]))[0]
    .id as string;
  const assign = (who: Actor, duty: "pack" | "label", on = true) =>
    s.q("select public.post_round_assign($1, $2, $3, $4)", [round, id(who), duty, on]);
  await assign(packer, "pack");
  await assign(packer2, "pack");
  await assign(labeller, "label");
  const tray = async (n: number) => (await summary(db, round)).trays.find((t) => t.tray === n)!;
  const packSql = "select public.post_tray_pack($1, $2, $3, $4, $5)";
  const undoSql = "select public.post_tray_undo($1, $2, $3, $4)";
  const parcels = () => s.own("select * from public.post_parcels where round_id = $1 order by tray, slot", [round]);
  return { ...s, guide, round, assign, tray, packSql, undoSql, parcels };
}

describe("counting a tray", () => {
  test("the same ten sent twice with one request count once; stale, zero and too many are refused", async () => {
    const s = await released();
    await actAs(db, packer);
    await actAs(db2, packer);
    const t = await s.tray(1);
    expect(t).toMatchObject({ total: 15, packed: 0, remaining: 15, special: false });
    const request = randomUUID();
    await Promise.all([db.query(s.packSql, [s.round, 1, 10, t.version, request]), db2.query(s.packSql, [s.round, 1, 10, t.version, request])]);
    const after = await s.tray(1);
    expect([after.packed, after.remaining]).toEqual([10, 5]);

    expect(await outcome(db2, s.packSql, [s.round, 1, 2, t.version, randomUUID()])).toBe("40001");
    expect(await outcome(db, s.packSql, [s.round, 1, 0, after.version, randomUUID()])).toBe("22023");
    expect(await outcome(db, s.packSql, [s.round, 1, 6, after.version, randomUUID()])).toBe("22023");
    await db.query(s.packSql, [s.round, 1, 5, after.version, randomUUID()]);
    expect(await s.tray(1)).toMatchObject({ packed: 15, remaining: 0 });
    await actAs(db2, poster);
  });

  test("undo takes back the last save only until its labels are on; nothing changes after hand over", async () => {
    const s = await released();
    await actAs(db, packer);
    await packTray(db, s.round, 1, 10);
    await packTray(db, s.round, 1, 3);
    const t = await s.tray(1);
    expect(t.undo).toBe(3);
    const request = randomUUID();
    await db.query(s.undoSql, [s.round, 1, t.version, request]);
    const back = await s.tray(1);
    expect([back.packed, back.remaining]).toEqual([10, 5]);
    // A retried undo changes nothing more.
    await db.query(s.undoSql, [s.round, 1, t.version, request]);
    expect((await s.tray(1)).packed).toBe(10);
    // The per-parcel tick box can't go around the tray count.
    const planned = (await s.parcels()).find((p) => p.status === "planned")!;
    await actAs(db, packer);
    expect(await outcome(db, "select public.post_parcel_pack($1, true)", [planned.id])).toBe("42501");
    await actAs(db, poster);
    expect(await outcome(db, "select public.post_parcel_pack($1, true)", [planned.id])).toBe("P0001");

    await actAs(db, packer);
    await packTray(db, s.round, 1);
    await packTray(db, s.round, 2);
    await actAs(db, labeller);
    await labelAll(db, s.round);
    await actAs(db, packer);
    const full = await s.tray(1);
    expect(full.undo).toBeNull();
    expect(await outcome(db, s.undoSql, [s.round, 1, full.version, randomUUID()])).toBe("P0001");

    await actAs(db, labeller);
    await trackAll(db, s.round);
    await actAs(db, poster);
    expect(Number((await s.q("select public.post_round_handover($1, null) as n", [s.round]))[0].n)).toBe(16);
    await actAs(db, packer);
    expect(await outcome(db, s.undoSql, [s.round, 1, full.version, randomUUID()])).toBe("P0001");
    expect(await outcome(db, s.packSql, [s.round, 1, 1, full.version, randomUUID()])).toBe("P0001");
    await actAs(db, poster);
    // Stock left once: 15 + 2 guides.
    expect((await s.own("select -sum(qty)::int as n from public.tute_stock_moves where tute_id = $1 and kind = 'post_out'", [s.guide]))[0].n).toBe(17);
  });

  test("a claimed tray belongs to its packer until a coordinator takes it over", async () => {
    const s = await released();
    await actAs(db, packer);
    await packTray(db, s.round, 1, 2);
    const t = await s.tray(1);
    await actAs(db, packer2);
    expect(await outcome(db, s.packSql, [s.round, 1, 1, t.version, randomUUID()])).toBe("40001");
    expect(await outcome(db, "select public.post_tray_claim($1, 1, true)", [s.round])).toBe("42501");
    await actAs(db, poster);
    await s.q("select public.post_tray_claim($1, 1, true)", [s.round]);
    await actAs(db, packer);
    expect(await outcome(db, s.packSql, [s.round, 1, 1, t.version, randomUUID()])).toBe("40001");
    await actAs(db, poster);
  });

  test("a void during packing and a correction after printing keep every count right", async () => {
    const s = await released();
    await actAs(db, packer);
    await packTray(db, s.round, 1, 10);
    await actAs(db, poster);
    const rows = await s.parcels();
    await s.q("select public.post_parcel_void($1)", [rows.find((p) => p.tray === 1 && p.status === "planned")!.id]);
    await s.q("select public.post_parcel_void($1)", [rows.find((p) => p.tray === 1 && p.status === "packed")!.id]);
    expect(await s.tray(1)).toMatchObject({ total: 13, packed: 9, remaining: 4 });
    const sum = await summary(db, s.round);
    expect(sum.pick[0]).toMatchObject({ total: 15, remaining: 6 });

    await actAs(db, packer);
    await packTray(db, s.round, 1);
    await packTray(db, s.round, 2);
    await actAs(db, labeller);
    await labelAll(db, s.round);
    await trackAll(db, s.round);
    await actAs(db, poster);
    const target = (await s.parcels()).find((p) => p.status === "packed")!;
    const values = { name: target.full_name, address: "No 3, Fixed Road", city: "Kandy", phone1: "", phone2: "", ref: target.reference };
    await s.q("select public.post_parcel_correct($1, 1, $2::jsonb, false)", [target.id, JSON.stringify(values)]);
    expect(await outcome(db, "select public.post_round_handover($1, null)", [s.round])).toBe("P0001");
    await actAs(db, labeller);
    const job = (await s.q(
      "select public.post_label_job_create($1, 'selected', null, $2::uuid[], 'mixed', $3::jsonb, 1, false, false, 1, null, null) as id",
      [s.round, [target.id], JSON.stringify(LAYOUT)],
    ))[0].id;
    await s.q("select public.post_label_job_printed($1)", [job]);
    await s.q("select public.post_label_job_applied($1, null)", [job]);
    await actAs(db, poster);
    expect(Number((await s.q("select public.post_round_handover($1, null) as n", [s.round]))[0].n)).toBe(14);
  });
});

describe("who can do what", () => {
  test("a packer gets counts, books and racks only", async () => {
    const s = await released();
    await actAs(db, packer);
    const sum = await summary(db, s.round);
    expect(sum.trays.map((t) => [t.total, t.special])).toEqual([[15, false], [1, true]]);
    const text = JSON.stringify(sum);
    for (const secret of ["Student 9905", "Test Road", "0771234567", "27GR-"]) expect(text).not.toContain(secret);
    expect((await db.query("select count(*)::int as n from public.post_parcels where round_id = $1", [s.round])).rows[0].n).toBe(0);
    const any = (await s.parcels())[0];
    await actAs(db, packer);
    for (const [sql, params] of [
      ["select public.post_round_labels($1)", [s.round]],
      ["select public.post_draft_labels($1)", [s.draft]],
      ["select public.post_label_job_create($1, 'all', null, null, 'mixed', $2::jsonb, 1, false, false, 1, null, null)", [s.round, JSON.stringify(LAYOUT)]],
      ["select public.post_parcel_correct($1, 1, '{}'::jsonb, false)", [any.id]],
      ["select public.post_parcel_set_tracking($1, 'EE123456789LK')", [any.id]],
      ["select public.post_parcel_void($1)", [any.id]],
      ["select public.post_round_handover($1, null)", [s.round]],
      ["select public.post_round_staff($1)", [s.round]],
    ] as const) {
      expect([sql, await outcome(db, sql, [...params])]).toEqual([sql, "42501"]);
    }
    await actAs(db, poster);
  });

  test("label staff work only on their assigned round and can track only labelled parcels", async () => {
    const s = await released();
    const other = await released();
    await other.assign(labeller, "label", false);
    await actAs(db, packer);
    await packTray(db, s.round, 1);
    await actAs(db, labeller);
    expect((await s.q("select public.post_round_labels($1) as l", [s.round]))[0].l.count).toBe(16);
    expect(await outcome(db, "select public.post_round_labels($1)", [other.round])).toBe("42501");
    const first = (await s.parcels()).find((p) => p.status === "packed")!;
    await actAs(db, labeller);
    expect(await outcome(db, "select public.post_parcel_set_tracking($1, 'EE111111111LK')", [first.id])).toBe("P0001");
    expect(await outcome(db, s.packSql, [s.round, 1, 1, 0, randomUUID()])).toBe("42501");
    expect(await outcome(db, "select public.post_parcel_void($1)", [first.id])).toBe("42501");
    expect(await outcome(db, "select public.post_round_handover($1, null)", [s.round])).toBe("42501");
    await labelAll(db, s.round);
    await db.query("select public.post_parcel_set_tracking($1, 'EE111111111LK')", [first.id]);
    const second = (await s.parcels()).find((p) => p.status === "packed" && p.id !== first.id)!;
    await actAs(db, labeller);
    expect(await outcome(db, "select public.post_parcel_set_tracking($1, 'EE111111111LK')", [second.id])).toBe("P0001");
    await actAs(db, poster);
  });

  test("a viewer sees progress but can't pack or print; jobs need an explicit grant and end at once", async () => {
    const s = await released();
    await actAs(db, viewer);
    expect((await summary(db, s.round)).trays).toHaveLength(2);
    expect(await outcome(db, s.packSql, [s.round, 1, 1, 0, randomUUID()])).toBe("42501");
    expect(await outcome(db, "select public.post_label_job_create($1, 'all', null, null, 'mixed', $2::jsonb, 1, false, false, 1, null, null)", [s.round, JSON.stringify(LAYOUT)])).toBe("42501");

    await actAs(db, poster);
    expect(await outcome(db, "select public.post_round_assign($1, $2, 'pack', true)", [s.round, id(postViewAdmin)])).toBe("P0001");
    const staff = (await s.q("select public.post_round_staff($1) as s", [s.round]))[0].s;
    expect(staff.assigned).toHaveLength(3);
    expect(staff.eligible.map((x: { id: string }) => x.id)).not.toContain(id(postViewAdmin));

    await actAs(db, packer);
    expect((await s.q("select public.post_my_rounds() as r"))[0].r.map((r: { id: string }) => r.id)).toContain(s.round);
    await packTray(db, s.round, 1, 1);
    await actAs(db, poster);
    await s.assign(packer, "pack", false);
    await actAs(db, packer);
    const t = await outcome(db, s.packSql, [s.round, 1, 1, 1, randomUUID()]);
    expect(t).toBe("42501");

    await actAs(db, poster);
    await s.assign(packer2, "pack");
    await asOwner(db);
    await db.query("update public.profiles set page_access = '{}'::jsonb where id = $1", [id(packer2)]);
    await actAs(db, packer2);
    expect(await outcome(db, "select public.post_packing_summary($1)", [s.round])).toBe("42501");
    await asOwner(db);
    await db.query("update public.profiles set page_access = '{\"post_pack\": \"edit\"}'::jsonb where id = $1", [id(packer2)]);
    await actAs(db, packer2);
    // Without the two-step code no duty opens.
    await actAs(db, { ...packer2, aal: "aal1" } as Actor);
    expect(await outcome(db, "select public.post_packing_summary($1)", [s.round])).toBe("42501");
    await actAs(db, poster);
  });
});
