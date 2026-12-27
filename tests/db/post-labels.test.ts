// Label Studio: draft labels match what release freezes, print jobs record exact parcels and revisions,
// a correction makes old prints stale and blocks hand over until the new label is applied.
// Made-up students from 990401.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createPerson, outcome, session, type Actor } from "./helpers";
import { LAYOUT, packAll, packTray, postScenario } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;

type Label = { tray: number; slot: number; name: string; address: string; city: string; phone1: string | null; phone2: string | null; ref: string };
type Parcel = Label & { id: string; special: boolean; status: string; label_rev: number; printed_rev: number | null; applied_rev: number | null };

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
});

afterAll(() => db.end());

/** A released pilot round: three regular learners, one double set and a two-learner household. */
async function released() {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { card, cls } = await s.newClass("Revision");
  const guide = await s.tute(cls, "Guide");
  await s.stock(guide, 50);
  await s.upload(card, [
    s.row(990401, { phone1: "0771234567", description: "27GR-001" }),
    s.row(990402, { phone1: "0771234568", phone2: "0711234568", description: "27GR-002" }),
    s.row(990403, { description: "27GR-003" }),
    s.row(990404, { sets: 2, description: "27GR-004" }),
    s.row(990405, { address: "No 9, Shared Lane", description: "27GR-005" }),
    s.row(990406, { address: "No 9, Shared Lane", description: "27GR-006" }),
  ]);
  await s.q("select public.post_draft_household($1, $2::uuid[], true)", [s.draft, [await s.rowId("990405"), await s.rowId("990406")]]);
  const draftLabels = (await s.q("select public.post_draft_labels($1) as l", [s.draft]))[0].l.labels as Label[];
  const p = await s.preview();
  const round = (await s.q("select public.post_draft_release($1, $2, $3, $4) as id", [s.draft, p.revision, p.fingerprint, randomUUID()]))[0].id as string;
  const labels = async () => (await s.q("select public.post_round_labels($1) as l", [round]))[0].l as { count: number; parcels: Parcel[] };
  /** One tray (n of it, or all), or every tray. */
  const pack = (tray?: number, qty?: number) => (tray ? packTray(db, round, tray, qty) : packAll(db, round));
  const job = (scope: string, opts: { tray?: number; ids?: string[]; reason?: string; request?: string } = {}) =>
    s.q(
      "select public.post_label_job_create($1, $2, $3, $4::uuid[], 'shared-specials', $5::jsonb, 1, false, false, 1, $6, $7) as id",
      [round, scope, opts.tray ?? null, opts.ids ?? null, JSON.stringify(LAYOUT), opts.reason ?? null, opts.request ?? null],
    ).then((r) => r[0].id as string);
  const jobSql = "select public.post_label_job_create($1, $2, $3, $4::uuid[], 'shared-specials', $5::jsonb, 1, false, false, 1, $6, null)";
  const get = async (id: string) => (await s.q("select public.post_label_job_get($1) as j", [id]))[0].j;
  return { ...s, guide, round, draftLabels, labels, pack, job, jobSql, get };
}

const strip = ({ tray, slot, name, address, city, phone1, phone2, ref }: Label) => ({ tray, slot, name, address, city, phone1, phone2, ref });

describe("draft labels", () => {
  test("the draft's labels are exactly the labels release freezes", async () => {
    const s = await released();
    const { count, parcels } = await s.labels();
    expect(count).toBe(5);
    expect(s.draftLabels.map(strip)).toEqual(parcels.map(strip));
    const shared = parcels.find((p) => p.name.includes(" & "))!;
    expect(shared).toMatchObject({ name: "Student 990405 & Student 990406", ref: expect.stringContaining("27GR-005") });
    expect(parcels.every((p) => p.label_rev === 1 && p.printed_rev === null && p.applied_rev === null)).toBe(true);
  });

  test("a viewer can preview draft labels but not read or print a round's labels", async () => {
    const s = await released();
    await actAs(db, viewer);
    expect(await outcome(db, "select public.post_draft_labels($1)", [s.draft])).toBe("ok");
    expect(await outcome(db, "select public.post_round_labels($1)", [s.round])).toBe("42501");
    expect(await outcome(db, s.jobSql, [s.round, "all", null, null, JSON.stringify(LAYOUT), null])).toBe("42501");
    await actAs(db, poster);
  });
});

describe("print jobs", () => {
  test("only packed trays print, in tray and slot order, and the same request makes one job", async () => {
    const s = await released();
    expect(await outcome(db, s.jobSql, [s.round, "all", null, null, JSON.stringify(LAYOUT), null])).toBe("P0001");
    const { parcels } = await s.labels();
    const trayOne = parcels.filter((p) => p.tray === 1);
    await s.pack(1, 1);
    if (trayOne.length > 1) expect(await outcome(db, s.jobSql, [s.round, "tray", 1, null, JSON.stringify(LAYOUT), null])).toBe("P0001");
    await s.pack();
    const request = randomUUID();
    const a = await s.job("all", { request });
    expect(await s.job("all", { request })).toBe(a);
    const j = await s.get(a);
    expect(j.stale).toBe(false);
    expect(j.parcels.map((p: Parcel) => p.id)).toEqual(parcels.map((p) => p.id));
    expect(new Set(j.parcels.map((p: Parcel) => p.id)).size).toBe(5);
  });

  test("printed and applied are separate, and a reprint needs a reason and changes nothing else", async () => {
    const s = await released();
    await s.pack();
    const before = await s.own("select coalesce(sum(qty), 0)::int as n from public.tute_stock_reservations where round_id = $1", [s.round]);
    const a = await s.job("all");
    expect(await outcome(db, "select public.post_label_job_applied($1, null)", [a])).toBe("P0001");
    expect((await s.q("select public.post_label_job_printed($1) as n", [a]))[0].n).toBe(5);
    const first = (await s.labels()).parcels[0];
    expect((await s.q("select public.post_label_job_applied($1, $2::uuid[]) as n", [a, [first.id]]))[0].n).toBe(1);
    expect((await s.labels()).parcels.filter((p) => p.applied_rev === 1)).toHaveLength(1);

    expect(await outcome(db, s.jobSql, [s.round, "selected", null, [first.id], JSON.stringify(LAYOUT), null])).toBe("P0001");
    const again = await s.job("selected", { ids: [first.id], reason: "Printer jam" });
    expect((await s.get(again)).job).toMatchObject({ reprint: true, reason: "Printer jam" });
    expect((await s.q("select public.post_label_job_printed($1) as n", [again]))[0].n).toBe(0);
    expect((await s.labels()).parcels.filter((p) => p.applied_rev === 1)).toHaveLength(1);
    const after = await s.own("select coalesce(sum(qty), 0)::int as n from public.tute_stock_reservations where round_id = $1", [s.round]);
    expect(after).toEqual(before);
  });

  test("a parcel from another round or an unpacked one is refused", async () => {
    const s = await released();
    const other = await released();
    await s.pack();
    const foreign = (await other.labels()).parcels[0].id;
    expect(await outcome(db, s.jobSql, [s.round, "selected", null, [foreign], JSON.stringify(LAYOUT), null])).toBe("40001");
    const layoutWithName = { ...LAYOUT, name: "Student 990401" };
    expect(await outcome(db, s.jobSql, [s.round, "all", null, null, JSON.stringify(layoutWithName), null])).toBe("23514");
  });
});

describe("corrections", () => {
  test("a correction keeps the parcel and tracking, makes old prints stale and blocks hand over until applied", async () => {
    const s = await released();
    await s.pack();
    const { parcels } = await s.labels();
    const a = await s.job("all");
    await s.q("select public.post_label_job_printed($1)", [a]);
    await s.q("select public.post_label_job_applied($1, null)", [a]);
    for (const [i, p] of parcels.entries()) await s.q("select public.post_parcel_set_tracking($1, $2)", [p.id, `EL${String(i).padStart(3, "0")}${String(Date.now()).slice(-6)}LK`]);

    const target = parcels[0];
    const tracking = (await s.own("select tracking_no from public.post_parcels where id = $1", [target.id]))[0].tracking_no;
    const values = { name: target.name, address: "No 1, Corrected Road", city: "Galle", phone1: "0779998888", phone2: "", ref: target.ref };
    expect((await s.q("select public.post_parcel_correct($1, 1, $2::jsonb, false) as r", [target.id, JSON.stringify(values)]))[0].r).toBe(2);
    expect(await outcome(db, "select public.post_parcel_correct($1, 1, $2::jsonb, false)", [target.id, JSON.stringify(values)])).toBe("40001");
    const fixed = (await s.own("select * from public.post_parcels where id = $1", [target.id]))[0];
    expect(fixed).toMatchObject({ tracking_no: tracking, label_rev: 2, printed_rev: 1, applied_rev: 1, whatsapp: "94779998888", city: "Galle" });

    expect((await s.get(a)).stale).toBe(true);
    expect(await outcome(db, "select public.post_label_job_printed($1)", [a])).toBe("40001");
    expect(await outcome(db, "select public.post_round_handover($1, null)", [s.round])).toBe("P0001");

    const fresh = await s.job("selected", { ids: [target.id] });
    await s.q("select public.post_label_job_printed($1)", [fresh]);
    await s.q("select public.post_label_job_applied($1, null)", [fresh]);
    expect((await s.q("select public.post_round_handover($1, null) as n", [s.round]))[0].n).toBe(5);
  });

  test("the address book changes only when asked, and bad values are refused", async () => {
    const s = await released();
    const p = (await s.labels()).parcels.find((x) => !x.name.includes("&"))!;
    const key = (await s.own("select student_key from public.post_parcels where id = $1", [p.id]))[0].student_key;
    const values = { name: p.name, address: "No 2, Book Road", city: "Matara", phone1: "", phone2: "", ref: p.ref };
    await s.q("select public.post_parcel_correct($1, 1, $2::jsonb, false)", [p.id, JSON.stringify(values)]);
    expect(await s.own("select 1 from public.student_addresses where student_key = $1 and address = 'No 2, Book Road'", [key])).toHaveLength(0);
    await s.q("select public.post_parcel_correct($1, 2, $2::jsonb, true)", [p.id, JSON.stringify(values)]);
    expect(await s.own("select checked from public.student_addresses where student_key = $1 and address = 'No 2, Book Road'", [key])).toEqual([{ checked: true }]);
    expect(await outcome(db, "select public.post_parcel_correct($1, 2, $2::jsonb, false)", [p.id, JSON.stringify({ ...values, phone1: "12345" })])).toBe("22023");
    expect(await outcome(db, "select public.post_parcel_correct($1, 2, $2::jsonb, false)", [p.id, JSON.stringify({ ...values, address: " " })])).toBe("22023");
    const log = await s.own("select summary, details from public.activity_log where entity_id = $1 and action = 'post.label_corrected'", [p.id]);
    expect(log).toHaveLength(2);
    expect(JSON.stringify(log)).not.toContain("Book Road");
  });
});

describe("layouts and tight fits", () => {
  test("layouts hold only layout keys; tight fits are kept per batch and logged by code", async () => {
    const s = await released();
    const name = `Test ${Date.now()}`;
    const id = (await s.q("select public.post_label_layout_save($1, $2::jsonb) as id", [name, JSON.stringify(LAYOUT)]))[0].id;
    expect((await s.q("select public.post_label_layouts_list() as l", []))[0].l).toEqual(
      expect.arrayContaining([expect.objectContaining({ id, name })]),
    );
    expect(await outcome(db, "select public.post_label_layout_save($1, $2::jsonb)", [name, JSON.stringify({ ...LAYOUT, address: "x" })])).toBe("23514");
    await s.q("select public.post_label_layout_delete($1)", [id]);

    const key = "a".repeat(64);
    await s.q("select public.post_label_fit_approve($1, $2, 'A-001')", [s.batch, key]);
    await s.q("select public.post_label_fit_approve($1, $2, 'A-001')", [s.batch, key]);
    expect((await s.q("select public.post_label_fits_list($1) as k", [s.batch]))[0].k).toEqual([key]);
    expect(await outcome(db, "select public.post_label_fit_approve($1, $2, 'Student 990401')", [s.batch, key])).toBe("22023");
    await actAs(db, viewer);
    expect(await outcome(db, "select public.post_label_fit_approve($1, $2, 'A-002')", [s.batch, "b".repeat(64)])).toBe("42501");
    await actAs(db, poster);
  });
});

describe("designs and the sender sheet", () => {
  const save = "select public.post_sender_save($1, $2, $3, $4, $5, $6::jsonb)";
  const details = ["Sample Institute", "No 1, Sample Road", "Sample City", "0110000000", ""];

  test("a layout may name one of the three designs and nothing else; older layouts without one still work", async () => {
    const s = await postScenario(db, poster);
    const put = (layout: object) => outcome(db, "select public.post_label_layout_save($1, $2::jsonb)", [`Design ${randomUUID().slice(0, 8)}`, JSON.stringify(layout)]);
    for (const design of ["classic", "city", "form"]) expect(await put({ ...LAYOUT, design })).toBe("ok");
    expect(await put(LAYOUT)).toBe("ok");
    expect(await put({ ...LAYOUT, design: "Student 990401" })).toBe("23514");
    await s.own("delete from public.post_label_layouts where name like 'Design %'", []);
  });

  test("a print job keeps the design it was made with", async () => {
    const s = await released();
    await s.pack();
    const id = (await s.q(s.jobSql + " as id", [s.round, "all", null, null, JSON.stringify({ ...LAYOUT, design: "city" }), null]))[0].id as string;
    expect((await s.get(id)).job.layout.design).toBe("city");
  });

  test("the team has one set of sender details: editors save, viewers read, others see nothing", async () => {
    const s = await postScenario(db, poster);
    const layout = JSON.stringify({ ...LAYOUT, design: "form" });
    await s.q(save, [...details, layout]);
    await s.q(save, ["Sample Institute Two", ...details.slice(1), layout]);
    expect((await s.own("select count(*)::int as n from public.post_sender", []))[0].n).toBe(1);

    await actAs(db, viewer);
    const read = (await db.query("select public.post_sender_get() as s")).rows[0].s;
    expect(read).toMatchObject({ name: "Sample Institute Two", city: "Sample City", phone1: "0110000000", phone2: null, layout: { design: "form" } });
    expect(await outcome(db, save, [...details, layout])).toBe("42501");
    expect(await outcome(db, "select * from public.post_sender", [])).toBe("42501");

    const outsider: Actor = { kind: "user", id: await createPerson(db, { pageAccess: {} }), aal: "aal2" };
    await actAs(db, outsider);
    expect(await outcome(db, "select public.post_sender_get()", [])).toBe("42501");
    await actAs(db, poster);
  });
});
