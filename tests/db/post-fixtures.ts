// Shared set-up for the Speed Post draft tests: a batch with its own open draft and small helpers.
// Students are made up (IDs from 990001).
import { expect } from "vitest";
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { actAs, asOwner, createBatch, createTute, type Actor } from "./helpers";

export const MONTH = "date_trunc('month', now() at time zone 'Asia/Colombo')::date";
export const NOV = `(${MONTH} - interval '1 month')::date`;

export type Row = Record<string, unknown>;

export type Preview = {
  revision: number;
  fingerprint: string;
  totals: { rows: number; learners: number; parcels: number; base_sets: number; extras: number; books: number; held: number };
  groups: { kind: "bulk" | "special"; parcels: number; books: number }[];
  pick: { tute_id: string; qty: number }[];
  blockers: { row_id: string; issue: string }[];
};

export const copies = (p: Preview, tute: string) => p.pick.find((t) => t.tute_id === tute)?.qty ?? 0;
export const issues = (p: Preview, kind: string) => p.blockers.filter((b) => b.issue === kind).length;

export async function postScenario(db: pg.Client, poster: Actor, kind: "main" | "top_up" = "main") {
  const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
  const own = async (sql: string, params: unknown[] = []) => {
    await asOwner(db);
    const rows = await q(sql, params);
    await actAs(db, poster);
    return rows;
  };
  const [m] = await q(`select to_char(${MONTH}, 'YYYY-MM') as m, to_char(${NOV}, 'YYYY-MM') as n`);
  const month = m.m as string;
  const nov = m.n as string;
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

  const batch = await createBatch(db);
  await actAs(db, poster);
  const draft = (await q(`select public.post_draft_open($1, ${MONTH}, $2) as id`, [batch, kind]))[0].id as string;
  const newClass = async (name: string) => {
    const cls = (await q("select public.fee_class_save(null, $1, $2, true) as id", [batch, `${name} ${Date.now()}`]))[0].id as string;
    const card = (await own("select id from public.post_cards where class_id = $1 and is_default", [cls]))[0].id as string;
    return { cls, card };
  };
  const tute = (cls: string, name: string, months: string[] = [MONTH]) =>
    createTute(db, cls, `${name} ${Date.now()} ${Math.random()}`, months);
  /** Put copies on the shelf. */
  const stock = (tuteId: string, qty: number) =>
    own("insert into public.tute_stock_moves (tute_id, qty, kind, note) values ($1, $2, 'opening_stock', 'test')", [tuteId, qty]);
  const revision = async () => (await own("select revision from public.post_drafts where id = $1", [draft]))[0].revision as number;
  const upload = async (card: string, rows: Row[]) => {
    const up = (await q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [draft, card, JSON.stringify(rows)]))[0].id;
    await q("select public.post_draft_apply($1, $2, $3)", [draft, up, await revision()]);
    const ids = (await own("select id from public.post_draft_rows where draft_id = $1", [draft])).map((r) => r.id);
    await q("select public.post_draft_rows_confirm($1, $2::uuid[])", [draft, ids]);
  };
  const rowId = async (stable: string) =>
    (await own("select id from public.post_draft_rows where draft_id = $1 and source ->> 'stable_key' = $2", [draft, stable]))[0].id as string;
  const preview = async () => (await q("select public.post_draft_preview($1) as p", [draft]))[0].p as Preview;
  const choose = async (stable: string, items: Row[]) =>
    q("select public.post_draft_choice_save($1, $2::jsonb)", [await rowId(stable), JSON.stringify(items)]);
  const extras = async (card: string, items: Row[]) =>
    q("select public.post_draft_set_save($1, $2, 'extra', null, $3::jsonb)", [draft, card, JSON.stringify(items)]);
  const decide = async (ids: string[], apply: boolean) =>
    q("select public.post_draft_extras_decide($1, $2::uuid[], $3)", [draft, ids, apply]);
  return { q, own, month, nov, row, batch, draft, newClass, tute, stock, revision, upload, rowId, preview, choose, extras, decide };
}

/** The reference layout as the label pages send it. */
export const LAYOUT = {
  orientation: "landscape", cols: 4, rows: 4, margin: 0, gap: 0, cutLines: true, showSlot: true, fontPt: 10,
  fields: { name: true, address: true, city: true, ref: true, tel: true },
};

/** Print every ready label of a round, confirm the sheets printed and mark them all applied. */
export async function labelAll(db: pg.Client, round: string) {
  const { rows } = await db.query(
    "select public.post_label_job_create($1, 'all', null, null, 'mixed', $2::jsonb, 1, false, false, 1, null, null) as id",
    [round, JSON.stringify(LAYOUT)],
  );
  await db.query("select public.post_label_job_printed($1)", [rows[0].id]);
  await db.query("select public.post_label_job_applied($1, null)", [rows[0].id]);
  return rows[0].id as string;
}

export type Tray = { tray: number; special: boolean; total: number; packed: number; remaining: number; version: number; undo: number | null };
export type Summary = { round: { status: string }; trays: Tray[]; pick: { tute_id: string; total: number; remaining: number }[] };

/** The packing station's view of a round. */
export const summary = async (db: pg.Client, round: string) =>
  (await db.query("select public.post_packing_summary($1) as s", [round])).rows[0].s as Summary;

/** Count n more parcels (default: the rest) of one tray as packed, as the packing station does. */
export async function packTray(db: pg.Client, round: string, tray: number, qty?: number, request: string = randomUUID()) {
  const t = (await summary(db, round)).trays.find((x) => x.tray === tray)!;
  const n = qty ?? t.remaining;
  if (n > 0) await db.query("select public.post_tray_pack($1, $2, $3, $4, $5)", [round, tray, n, t.version, request]);
}

/** Pack every tray of a pilot round. */
export async function packAll(db: pg.Client, round: string) {
  for (const t of (await summary(db, round)).trays) await packTray(db, round, t.tray);
}

/** Give every packed parcel a unique tracking number (its current label must be on). */
export async function trackAll(db: pg.Client, round: string) {
  const labels = (await db.query("select public.post_round_labels($1) as l", [round])).rows[0].l as { parcels: { id: string; status: string }[] };
  for (const [i, p] of labels.parcels.filter((x) => x.status === "packed").entries()) {
    await db.query("select public.post_parcel_set_tracking($1, $2)", [p.id, `EP${Date.now()}${i}${Math.floor(Math.random() * 1000)}LK`]);
  }
}

/**
 * The specification's December example: four cards, 194 rows, one learner on two cards,
 * a double set and two November kits. Gives 8 trays [149, 2, 24, 14, 1, 1, 1, 1] and 408 books.
 */
export async function buildDecember(s: Awaited<ReturnType<typeof postScenario>>) {
  const gr = await s.newClass("Grand Revision");
  const mr = await s.newClass("08 Month Revision");
  const fp = (await s.q("select public.post_card_save(null, $1, $2, 'Grand Revision Full Payment', '27GRF.P', null) as id", [s.batch, gr.cls]))[0].id;
  const sp = (await s.q("select public.post_card_save(null, $1, null, 'Specials', 'SP', null) as id", [s.batch]))[0].id;
  const g = [await s.tute(gr.cls, "GR Dec 1"), await s.tute(gr.cls, "GR Dec 2")];
  const gn = [await s.tute(gr.cls, "GR Nov 1", [NOV]), await s.tute(gr.cls, "GR Nov 2", [NOV])];
  await s.tute(mr.cls, "8MR Dec 1");
  await s.tute(mr.cls, "8MR Dec 2");
  const grExtra = await s.tute(gr.cls, "GR starter", []);
  const mrExtra = await s.tute(mr.cls, "8MR starter", []);
  await s.extras(gr.card, [{ tute_id: grExtra, qty: 1 }]);
  await s.extras(mr.card, [{ tute_id: mrExtra, qty: 1 }]);

  let id = 990100;
  const many = (n: number, over: Row = {}) => Array.from({ length: n }, () => s.row(id++, over));
  // The learner on both lists has no Student ID: a person confirms the match.
  const shared = { stable_key: null, name: "Student 999999", mobile1: "0779999999", phone1: "0779999999", source_row: 999 };
  await s.upload(fp, many(104));
  await s.upload(gr.card, [...many(45), s.row(999999, shared), ...many(2, { new_student: true })]);
  await s.upload(mr.card, [...many(24), ...many(14, { new_student: true }), s.row(999999, { ...shared, new_student: true })]);
  await s.upload(sp, [s.row(990901, { sets: 2, name: "Student 990901 / Student 990902" }), s.row(990902, { content_month: s.nov, new_student: true }), s.row(990903, { content_month: s.nov })]);

  const overlap = (await s.own("select id from public.post_draft_rows where draft_id = $1 and source ->> 'name' = 'Student 999999'", [s.draft])).map((r) => r.id);
  expect(overlap).toHaveLength(2);
  await s.q("select public.post_draft_same_learner($1, $2::uuid[], true)", [s.draft, overlap]);

  const newIds = async (card: string) =>
    (await s.own("select id from public.post_draft_rows where draft_id = $1 and card_id = $2 and new_student", [s.draft, card])).map((r) => r.id);
  await s.decide(await newIds(gr.card), true);
  const mrNew = await newIds(mr.card);
  expect(mrNew).toHaveLength(15);
  await s.decide(mrNew, true);
  await s.choose("990901", g.map((t) => ({ action: "only", tute_id: t, qty: 1 })));
  await s.choose("990902", [...gn.map((t) => ({ action: "only", tute_id: t, month: s.nov, qty: 1 })), { action: "add", tute_id: grExtra, month: s.nov, qty: 1 }]);
  await s.choose("990903", gn.map((t) => ({ action: "only", tute_id: t, month: s.nov, qty: 1 })));
  return { gr, mr, fp, sp, g, gn, grExtra, mrExtra, mrNew };
}
