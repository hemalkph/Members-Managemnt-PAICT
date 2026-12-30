// Special students: more tutes, or only some, for a few people of a class. One parcel each, nothing sent twice,
// and a class list never takes their choice away. Made-up students from 990601.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";
import { copies, issues, MONTH, NOV, postScenario, type Preview, type Row } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  // Other test files run older Speed Post migrations again. This also proves it can run twice.
  for (const file of ["20270224000134_post_rounds", "20270225000135_post_special_students", "20270225000135_post_special_students", "20270226000136_post_round_cancel_undo"])
    await db.query(readFileSync(`supabase/migrations/${file}.sql`, "utf8"));
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
  await db.query("update public.app_settings set post_uses_stock = false where id");
});
beforeEach(() => actAs(db, poster));
afterAll(async () => {
  await asOwner(db);
  await db.query("update public.app_settings set post_uses_stock = true where id");
  await db.end();
});

type Saved = { ids: string[]; revision: number };
type Tray = { tray: number; special: boolean; items: { tute_id: string }[]; left_out: { tute_id: string }[] };

/** One class with two tutes this month and one of the month before. */
async function month() {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { cls, card } = await s.newClass("Revision");
  const dec = [await s.tute(cls, "Guide"), await s.tute(cls, "Paper")];
  const nov = await s.tute(cls, "Older guide", [NOV]);
  const student = (n: number, over: Row = {}): Row => s.row(n, { stable_key: null, mobile1: `0770${n}`, phone1: `0770${n}`, ...over });
  const withNov = [{ action: "add", tute_id: nov, month: s.nov, qty: 1 }];
  const onlyNov = [{ action: "only", tute_id: nov, month: s.nov, qty: 1 }];

  const round = (draft: string) => {
    const one = async (sql: string, params: unknown[] = []) => (await s.q(`select ${sql} as x`, [draft, ...params]))[0].x;
    const preview = () => one("public.post_draft_preview($1)") as Promise<Preview>;
    const stage = (rows: Row[]) => one("public.post_draft_stage($1, $2, 'list.csv', $3::jsonb)", [card, JSON.stringify(rows)]);
    return {
      draft,
      preview,
      stage,
      review: async (rows: Row[]) => (await one("public.post_draft_review($1, $2)", [await stage(rows)])) as { removed: { name: string }[] },
      list: async (rows: Row[]) => {
        const up = await stage(rows);
        await one("public.post_draft_apply($1, $2, $3)", [up, (await preview()).revision]);
        await one("public.post_draft_confirm_clean($1)");
      },
      special: async (rows: Row[]) => {
        const saved = (await one("public.post_draft_special_save($1, $2::jsonb)", [JSON.stringify(rows)])) as Saved;
        await one("public.post_draft_confirm_clean($1)");
        return saved;
      },
      rows: async () =>
        s.own(
          `select r.id, r.source ->> 'name' as name, r.special, r.special_ok, r.source_key like 'sp:%' as off_list, r.sets,
                  (select count(*)::int from public.post_draft_choices c where c.row_id = r.id) as choices
             from public.post_draft_rows r where r.draft_id = $1 order by 2`,
          [draft],
        ),
      release: async () => {
        const p = await preview();
        return (await one("public.post_draft_release($1, $2, $3, $4)", [p.revision, p.fingerprint, randomUUID()])) as string;
      },
    };
  };
  const next = async () => round((await s.q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id as string);
  /** What one student was sent, over every round. */
  const sentTo = async (name: string) =>
    (
      await s.own(
        `select pi.tute_id, pi.qty from public.post_parcel_items pi join public.post_parcels p on p.id = pi.parcel_id
           join public.post_rounds r on r.id = p.round_id where r.batch_id = $1 and upper(p.full_name) = upper($2) and pi.active`,
        [s.batch, name],
      )
    ).flatMap((r) => Array.from({ length: r.qty as number }, () => r.tute_id as string)).sort();
  const listed = async () =>
    (await s.own(`select full_name from public.post_list_students where card_id = $1 and month = ${MONTH} order by 1`, [card])).map((r) => r.full_name as string);
  const entry = (n: number, special: string, choices: Row[], over: Row = {}) => ({ ...student(n), card_id: card, description: special, special, ok: true, choices, ...over });
  return { ...s, cls, card, dec, novTute: nov, withNov, onlyNov, student, entry, first: round(s.draft), next, sentTo, listed };
}

describe("special students", () => {
  test("their list comes first: packing waits for a check, and the class list finds them later", async () => {
    const m = await month();
    await m.first.special([m.entry(990601, "NOV TUTES INCLUDE", m.withNov, { ok: false }), m.entry(990602, "NOV TUTE ONLY", m.onlyNov)]);
    let p = await m.first.preview();
    expect([issues(p, "special"), p.blockers.length]).toEqual([1, 1]);
    await expect(m.first.release()).rejects.toThrow(/still need/);
    // Not students of the class's own list.
    expect(await m.listed()).toEqual([]);

    const waiting = (await m.first.rows())[0];
    await m.first.special([{ row_id: waiting.id, special: "NOV TUTES INCLUDE", ok: true, choices: m.withNov }]);
    p = await m.first.preview();
    expect(p.blockers).toEqual([]);
    expect([p.totals.parcels, copies(p, m.dec[0]), copies(p, m.novTute)]).toEqual([2, 1, 2]);

    // The first of them is in the class list, typed another way. It is the same row, with the same parcel.
    const list = [m.student(990601, { name: "STUDENT  990601", mobile1: "+94 770 990601" }), m.student(990603)];
    expect((await m.first.review(list)).removed).toEqual([]);
    await m.first.list(list);
    expect(await m.first.rows()).toMatchObject([
      { name: "STUDENT  990601", special: "NOV TUTES INCLUDE", special_ok: true, off_list: false, choices: 1 },
      { name: "Student 990602", special: "NOV TUTE ONLY", off_list: true, choices: 1 },
      { name: "Student 990603", special: null, off_list: false, choices: 0 },
    ]);
    expect(await m.listed()).toEqual(["Student 990601", "Student 990603"]);

    // A new class list without them keeps them too.
    await m.first.list([m.student(990603)]);
    expect((await m.first.rows()).map((r) => [r.special, r.off_list])).toEqual([["NOV TUTES INCLUDE", true], ["NOV TUTE ONLY", true], [null, false]]);
    await m.first.release();
    expect(await m.sentTo("Student 990601")).toEqual([...m.dec, m.novTute].sort());
    expect(await m.sentTo("Student 990602")).toEqual([m.novTute]);
  });

  test("on the class list already: one parcel with the special tutes, and undo puts back what was there", async () => {
    const m = await month();
    await m.first.list([m.student(990611), m.student(990612)]);
    const { ids } = await m.first.special([m.entry(990611, "NOV TUTE ONLY", m.onlyNov), m.entry(990613, "- 2", [], { sets: 2 })]);
    let p = await m.first.preview();
    expect([p.totals.parcels, copies(p, m.dec[0]), copies(p, m.novTute)]).toEqual([3, 3, 1]);
    expect(await m.listed()).toEqual(["Student 990611", "Student 990612"]);

    // The same file again changes nothing that a person answered.
    await m.first.special([m.entry(990611, "NOV TUTE ONLY", m.withNov, { ok: false })]);
    expect((await m.first.preview()).fingerprint).toBe(p.fingerprint);

    await m.first.special(ids.map((row_id) => ({ row_id, special: null, content_month: null, choices: [] })));
    p = await m.first.preview();
    expect([p.totals.parcels, copies(p, m.novTute), p.groups.length]).toEqual([2, 0, 1]);
    const [one, , off] = await m.first.rows();
    expect(one).toMatchObject({ special: null, special_ok: false, sets: 1 });

    // Undo brings the one who is on no list back, with the same parcel.
    await m.first.special([{ row_id: off.id, special: "- 2", ok: true, sets: 2, choices: [] }]);
    p = await m.first.preview();
    expect([p.totals.parcels, copies(p, m.dec[0])]).toEqual([3, 4]);
    // So does their file, dropped again after they were taken off.
    await m.first.special([{ row_id: off.id, special: null, choices: [] }]);
    await m.first.special([m.entry(990613, "- 2", [], { sets: 2 })]);
    expect((await m.first.preview()).fingerprint).toBe(p.fingerprint);
  });

  test("a later round sends the new tutes only, and never the tutes that were left out on purpose", async () => {
    const m = await month();
    await m.first.list([m.student(990621), m.student(990622)]);
    await m.first.special([m.entry(990623, "NOV TUTE ONLY", m.onlyNov)]);
    await m.first.release();

    const two = await m.next();
    await two.special([m.entry(990621, "NOV TUTES INCLUDE", m.withNov)]);
    const p = await two.preview();
    expect([p.totals.parcels, copies(p, m.novTute), copies(p, m.dec[0])]).toEqual([1, 1, 0]);
    // Packers see that December's tutes stay out: this student has them already.
    const second = await two.release();
    const [tray] = ((await m.q("select public.post_packing_summary($1) as s", [second]))[0].s as { trays: Tray[] }).trays;
    expect(tray.items).toMatchObject([{ tute_id: m.novTute, month: m.nov }]);
    expect(tray.left_out.map((t) => t.tute_id).sort()).toEqual([...m.dec].sort());
    expect(await m.sentTo("Student 990621")).toEqual([...m.dec, m.novTute].sort());

    // The whole class again, with the student who has December's tutes already: nobody gets anything twice.
    const three = await m.next();
    await three.list([m.student(990621), m.student(990622), m.student(990623), m.student(990624)]);
    expect((await three.preview()).totals).toMatchObject({ parcels: 1, done: 3 });
    expect((await three.rows()).map((r) => r.special)).toEqual([null, null, null, null]);
  });

  test("the same parcels follow each other, and packers see what must stay out", async () => {
    const m = await month();
    await m.first.list([m.student(990631)]);
    await m.first.special([m.entry(990632, "A", m.withNov), m.entry(990633, "B", m.onlyNov), m.entry(990634, "A", m.withNov), m.entry(990635, "B", m.onlyNov)].map((x, i) => ({ ...x, source_row: i + 2 })));
    const round = await m.first.release();
    const trays = ((await m.q("select public.post_packing_summary($1) as s", [round]))[0].s as { trays: Tray[] }).trays;
    expect(trays.map((t) => [t.special, t.items.length, t.left_out.length])).toEqual([[false, 2, 0], [true, 3, 0], [true, 3, 0], [true, 1, 2], [true, 1, 2]]);
    expect(trays[4].left_out.map((t) => t.tute_id).sort()).toEqual([...m.dec].sort());
  });

  test("each class comes with its tutes of the months before", async () => {
    const m = await month();
    const over = (await m.q(`select public.post_draft_overview($1, ${MONTH}) as o`, [m.batch]))[0].o as { cards: { id: string; months: unknown }[] };
    expect(over.cards.find((c) => c.id === m.card)!.months).toMatchObject([{ month: m.nov, items: [{ tute_id: m.novTute, qty: 1 }] }]);
  });

  test("only people who prepare Speed Post can change them, on their own sheet", async () => {
    const m = await month();
    const other = await month();
    const { ids } = await other.first.special([other.entry(990641, "", other.withNov)]);
    const call = (draft: string, rows: unknown) => expect(db.query("select public.post_draft_special_save($1, $2::jsonb)", [draft, JSON.stringify(rows)])).rejects;
    await call(m.draft, [{ row_id: ids[0], special: null, choices: [] }]).toThrow(/sheet changed/);
    await call(m.draft, [{ ...m.student(990642), card_id: other.card, special: "", choices: [] }]).toThrow(/class of this batch/);
    await call(m.draft, [{ ...m.student(990642), card_id: m.card, special: "", choices: [{ action: "add", tute_id: randomUUID(), qty: 1 }] }]).toThrow(/1 to 10 copies/);
    await call(m.draft, []).toThrow(/1 to 1,000/);
    expect((await m.first.rows()).length).toBe(0);
    await actAs(db, viewer);
    await call(other.draft, [{ row_id: ids[0], special: null, choices: [] }]).toThrow(/not allowed/);
    await actAs(db, { kind: "anon" });
    await call(other.draft, []).toThrow(/permission denied/);
  });
});
