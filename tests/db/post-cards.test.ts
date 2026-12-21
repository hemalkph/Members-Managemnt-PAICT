// Speed Post cards and reviewed drafts: several cards per class, replacing one card's
// list leaves the others and their edits alone, stale or repeated saves are safe.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270129000108_post_cards.sql";
const MONTH = "date_trunc('month', now() at time zone 'Asia/Colombo')::date";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;
let batch = "";
let otherBatch = "";
let classId = "";
let fullPay = "";
let regular = "";
let foreignCard = "";
let draft = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
/** A made-up postal row as the browser sends it (Student IDs from 990001). */
const row = (id: number, over: Record<string, unknown> = {}) => ({
  source_row: id - 989999,
  stable_key: String(id),
  name: `Student ${id}`,
  address: `No ${id % 50}, Test Road`,
  city: "Kandy",
  mobile1: `077${id}`.slice(0, 10),
  mobile2: "",
  description: "27GRDEC",
  display_name: `Student ${id}`,
  phone1: `077${id}`.slice(0, 10),
  phone2: null,
  card_code: "27GR",
  content_month: null,
  sets: 1,
  new_student: false,
  issues: [],
  ...over,
});
/** Read a private table as the owner, then act as the poster again. */
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  const rows = await q(sql, params);
  await actAs(db, poster);
  return rows;
};
/** The draft's revision, read as the owner (the table is private), then back to the poster. */
const revision = async () => {
  await asOwner(db);
  const [r] = await q("select revision from public.post_drafts where id = $1", [draft]);
  await actAs(db, poster);
  return r.revision as number;
};
const stage = async (card: string, rows: unknown[]) =>
  (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [draft, card, JSON.stringify(rows)]))[0].id as string;
const apply = async (upload: string, rev?: number) =>
  (await q("select public.post_draft_apply($1, $2, $3) as r", [draft, upload, rev ?? (await revision())]))[0].r;
const classCount = async () =>
  (await q(`select students from public.post_lists($1, ${MONTH}) where class_id = $2`, [batch, classId]))[0].students as number;

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
  batch = await createBatch(db);
  otherBatch = await createBatch(db);
  await actAs(db, poster);
  classId = (await q("select public.fee_class_save(null, $1, $2, true) as id", [batch, `Grand Revision ${Date.now()}`]))[0].id;
});

afterAll(() => db.end());

describe("cards", () => {
  test("every class gets a default card; more cards can link to one class", async () => {
    await asOwner(db);
    expect((await q("select count(*)::int as n from public.post_cards where class_id = $1 and is_default", [classId]))[0].n).toBe(1);
    await actAs(db, poster);
    fullPay = (await q("select public.post_card_save(null, $1, $2, 'Grand Revision Full Payment', '27grf.p', null) as id", [batch, classId]))[0].id;
    regular = (await q("select public.post_card_save(null, $1, $2, 'Grand Revision', '27GR', null) as id", [batch, classId]))[0].id;
    const cls2 = (await q("select public.fee_class_save(null, $1, $2, true) as id", [otherBatch, `Theory ${Date.now()}`]))[0].id;
    foreignCard = (await q("select public.post_card_save(null, $1, $2, '2028 Theory', '28TH', null) as id", [otherBatch, cls2]))[0].id;
    expect((await q("select code from public.post_cards where id = $1", [fullPay]))[0].code).toBe("27GRF.P");
    // Codes are unique within a batch; a class from another batch is refused.
    expect(await outcome(db, "select public.post_card_save(null, $1, $2, 'Again', '27GR', null)", [batch, classId])).toBe("P0001");
    expect(await outcome(db, "select public.post_card_save(null, $1, $2, 'Wrong', 'XX', null)", [batch, cls2])).toBe("P0001");
    // A specials card has no class.
    expect(await outcome(db, "select public.post_card_save(null, $1, null, 'Specials', 'SP', null)", [batch])).toBe("ok");
  });

  test("a viewer reads cards but cannot write anything", async () => {
    await actAs(db, viewer);
    expect(await outcome(db, "select * from public.post_cards where batch_id = $1", [batch])).toBe("ok");
    expect(await outcome(db, "select public.post_card_save(null, $1, $2, 'X', 'XY', null)", [batch, classId])).toBe("42501");
    expect(await outcome(db, `select public.post_draft_open($1, ${MONTH}, 'main')`, [batch])).toBe("42501");
    expect(await outcome(db, "select * from public.post_draft_rows")).toBe("42501");
    expect(await outcome(db, "select * from public.post_uploads")).toBe("42501");
  });
});

describe("drafts", () => {
  test("two lists of two with one shared student count three for the class", async () => {
    await actAs(db, poster);
    draft = (await q(`select public.post_draft_open($1, ${MONTH}, 'main') as id`, [batch]))[0].id;
    expect((await q(`select public.post_draft_open($1, ${MONTH}, 'main') as id`, [batch]))[0].id).toBe(draft);
    await apply(await stage(fullPay, [row(990001), row(990002)]));
    await apply(await stage(regular, [row(990002), row(990003)]));
    expect(await classCount()).toBe(3);
    expect(await revision()).toBe(2);
  });

  test("replacing one card keeps the other card's rows and edits", async () => {
    const [edited] = await own("select id from public.post_draft_rows where draft_id = $1 and card_id = $2 and source_key = 'id:990001'", [draft, fullPay]);
    await q("select public.post_draft_row_save($1, $2::jsonb)", [edited.id, JSON.stringify({ address: "No 1, Corrected Road", address_ok: true })]);

    const upload = await stage(regular, [row(990004)]);
    const diff = (await q("select public.post_draft_review($1, $2) as d", [draft, upload]))[0].d;
    expect([diff.added.length, diff.removed.length, diff.changed.length, diff.unchanged]).toEqual([1, 2, 0, 0]);
    await apply(upload);

    const kept = await own("select source_key, address, address_ok from public.post_draft_rows where draft_id = $1 and card_id = $2 order by source_key", [draft, fullPay]);
    expect(kept.map((r) => r.source_key)).toEqual(["id:990001", "id:990002"]);
    expect(kept[0]).toMatchObject({ address: "No 1, Corrected Road", address_ok: true });
    expect(await classCount()).toBe(3);
  });

  test("an unchanged source keeps the correction; a changed source needs confirming again", async () => {
    await apply(await stage(fullPay, [row(990001), row(990002)]));
    let [r] = await own("select address, address_ok from public.post_draft_rows where draft_id = $1 and source_key = 'id:990001'", [draft]);
    expect(r).toMatchObject({ address: "No 1, Corrected Road", address_ok: true });

    const upload = await stage(fullPay, [row(990001, { address: "No 7, New Road" }), row(990002)]);
    const diff = (await q("select public.post_draft_review($1, $2) as d", [draft, upload]))[0].d;
    expect(diff.changed).toHaveLength(1);
    expect(diff.conflicts).toHaveLength(1);
    await apply(upload);
    [r] = await own("select address, address_ok from public.post_draft_rows where draft_id = $1 and source_key = 'id:990001'", [draft]);
    expect(r).toMatchObject({ address: "No 7, New Road", address_ok: false });
  });

  test("a repeated apply changes nothing; a stale one is refused", async () => {
    const upload = await stage(regular, [row(990004), row(990005)]);
    const before = await revision();
    await apply(upload, before);
    expect(await revision()).toBe(before + 1);
    await apply(upload, before);
    expect(await revision()).toBe(before + 1);

    const stale = await stage(regular, [row(990006)]);
    expect(await outcome(db, "select public.post_draft_apply($1, $2, $3)", [draft, stale, before])).toBe("40001");
    expect((await own("select count(*)::int as n from public.post_draft_rows where draft_id = $1 and card_id = $2", [draft, regular]))[0].n).toBe(2);
  });

  test("a card from another batch and someone else's upload are refused", async () => {
    expect(await outcome(db, "select public.post_draft_stage($1, $2, 'x.csv', $3::jsonb)", [draft, foreignCard, JSON.stringify([row(990007)])])).toBe(
      "P0001",
    );
    const upload = await stage(regular, [row(990007)]);
    const rev = await revision();
    const other: Actor = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit" } }), aal: "aal2" };
    await actAs(db, other);
    expect(await outcome(db, "select public.post_draft_apply($1, $2, $3)", [draft, upload, rev])).toBe("P0001");
    await actAs(db, poster);
  });

  test("confirming clean addresses in bulk skips rows with no address", async () => {
    await apply(await stage(regular, [row(990008), row(990009, { address: "" })]));
    const ids = (await own("select id from public.post_draft_rows where draft_id = $1 and card_id = $2", [draft, regular])).map((r) => r.id);
    expect((await q("select public.post_draft_rows_confirm($1, $2::uuid[]) as n", [draft, ids]))[0].n).toBe(1);
  });
});

describe("the old list path", () => {
  test("still writes the class's default card, and rerunning the migration keeps the totals", async () => {
    await actAs(db, poster);
    const cls = (await q("select public.fee_class_save(null, $1, $2, true) as id", [otherBatch, `Revision ${Date.now()}`]))[0].id;
    const rows = [990011, 990012].map((id) => ({ student_key: `k${id}`, full_name: `Student ${id}`, whatsapp: "94771234567", address: "No 1, Road" }));
    expect((await q(`select public.post_list_replace($1, ${MONTH}, 'old.csv', $2::jsonb) as n`, [cls, JSON.stringify(rows)]))[0].n).toBe(2);
    const before = await q(`select class_id, students, with_address from public.post_lists($1, ${MONTH})`, [otherBatch]);
    expect(before.find((r) => r.class_id === cls)?.students).toBe(2);

    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    // Two students on the list and no paid count: the whole class is Online.
    expect((await q(`select public.tute_online_share($1, ${MONTH})::float as x`, [cls]))[0].x).toBe(1);
    await actAs(db, poster);
    expect(await q(`select class_id, students, with_address from public.post_lists($1, ${MONTH})`, [otherBatch])).toEqual(before);
  });

  test("on a pilot batch, the old upload cannot overwrite a card under review", async () => {
    await asOwner(db);
    await q("update public.batches set post_pilot = true where id = $1", [batch]);
    await actAs(db, poster);
    const def = (await q("select id from public.post_cards where class_id = $1 and is_default", [classId]))[0].id;
    await apply(await stage(def, [row(990021)]));
    const old = JSON.stringify([{ student_key: "k990022", full_name: "Student 990022", whatsapp: null, address: "No 2, Road" }]);
    expect(await outcome(db, `select public.post_list_replace($1, ${MONTH}, 'old.csv', $2::jsonb)`, [classId, old])).toBe("P0001");
    expect(await outcome(db, `select public.post_list_delete($1, ${MONTH})`, [classId])).toBe("P0001");
  });
});
