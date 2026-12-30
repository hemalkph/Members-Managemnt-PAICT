// Several rounds of one month at once: nobody gets the same tutes twice, and the first round is left alone.
// Made-up students from 990501, without Student IDs unless a test gives them one, as the LMS lists come.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";
import { issues, MONTH, NOV, postScenario, type Preview, type Row } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;

type Earlier = {
  sent: { row_id: string; round_no: number; month: string; tray: number; slot: number; covered: boolean; more: boolean }[];
  ask: { row_id: string; key: string; round_no: number; tray: number; slot: number; name: string; phone1: string | null }[];
};

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  // Other test files run older Speed Post migrations again. This also proves it can run on a database with rounds.
  await db.query(readFileSync("supabase/migrations/20270224000134_post_rounds.sql", "utf8"));
  // Later ones replace some of the same functions, so they come after it here as they do live.
  await db.query(readFileSync("supabase/migrations/20270225000135_post_special_students.sql", "utf8"));
  await db.query(readFileSync("supabase/migrations/20270226000136_post_round_cancel_undo.sql", "utf8"));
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

/** A batch with one class. Each round is opened, filled and released on its own. */
async function month() {
  const s = await postScenario(db, poster);
  await s.own("update public.batches set post_pilot = true where id = $1", [s.batch]);
  const { cls, card } = await s.newClass("Revision");
  await s.tute(cls, "Guide");
  await s.tute(cls, "Paper");
  const student = (n: number, over: Row = {}): Row => s.row(n, { stable_key: null, mobile1: `0770${n}`, phone1: `0770${n}`, ...over });

  const round = (draft: string) => {
    const one = async (sql: string, params: unknown[] = []) => (await s.q(`select ${sql} as x`, [draft, ...params]))[0].x;
    const preview = () => one("public.post_draft_preview($1)") as Promise<Preview>;
    const row = async (name: string, onCard = card) =>
      (await s.own("select * from public.post_draft_rows where draft_id = $1 and card_id = $2 and source ->> 'name' = $3", [draft, onCard, name]))[0] as {
        id: string; recipient_key: string; also: string[]; address: string; address_ok: boolean; display_name: string; sets: number;
      };
    return {
      draft,
      preview,
      row,
      add: async (rows: Row[], onCard = card) => {
        const up = await one("public.post_draft_stage($1, $2, 'list.csv', $3::jsonb)", [onCard, JSON.stringify(rows)]);
        await one("public.post_draft_apply($1, $2, $3)", [up, (await preview()).revision]);
        await one("public.post_draft_confirm_clean($1)");
      },
      earlier: () => one("public.post_draft_earlier($1)") as Promise<Earlier>,
      answer: async (name: string, key: string, same: boolean | null) => s.q("select public.post_draft_sent_before($1, $2, $3)", [(await row(name)).id, key, same]),
      release: async () => {
        const p = await preview();
        return (await one("public.post_draft_release($1, $2, $3, $4)", [p.revision, p.fingerprint, randomUUID()])) as string;
      },
    };
  };
  const next = async () => round((await s.q(`select public.post_draft_open($1, ${MONTH}, 'top_up') as id`, [s.batch]))[0].id as string);
  /** Copies one student was sent this month, over every round. */
  const copiesOf = async (name: string) =>
    (
      await s.own(
        `select coalesce(sum(pi.qty), 0)::int as n from public.post_parcel_items pi join public.post_parcels p on p.id = pi.parcel_id
           join public.post_rounds r on r.id = p.round_id where r.batch_id = $1 and p.full_name = $2 and pi.active`,
        [s.batch, name],
      )
    )[0].n as number;
  const listed = async (on = card) =>
    (await s.own(`select full_name from public.post_list_students where card_id = $1 and month = ${MONTH} order by full_name`, [on])).map((r) => r.full_name as string);
  const rounds = async () =>
    s.own(
      `select r.round_no, r.status, (select count(*)::int from public.post_parcels p where p.round_id = r.id and p.status <> 'void') as parcels
         from public.post_rounds r where r.batch_id = $1 order by r.round_no`,
      [s.batch],
    );
  return { ...s, cls, card, student, first: round(s.draft), next, copiesOf, listed, rounds };
}

describe("two rounds at once", () => {
  test("the whole list again: students of round 1 are left out, round 1 keeps packing", async () => {
    const m = await month();
    await m.first.add([m.student(990501), m.student(990502)]);
    const one = await m.first.release();

    const two = await m.next();
    // The same students typed another way, and one new student.
    await two.add([m.student(990501), m.student(990502, { name: "STUDENT  990502", mobile1: "+94 770 990502" }), m.student(990503)]);
    expect((await two.preview()).totals).toMatchObject({ parcels: 1, done: 2 });
    const { sent, ask } = await two.earlier();
    expect(ask).toEqual([]);
    expect(sent.map((r) => [r.round_no, r.covered, r.more])).toEqual([[1, true, false], [1, true, false]]);
    expect(sent.map((r) => `${r.tray}-${r.slot}`).sort()).toEqual(["1-1", "1-2"]);
    // The month's list has everyone once, so stock and class totals count nobody twice.
    expect(await m.listed()).toEqual(["Student 990501", "Student 990502", "Student 990503"]);

    const second = await two.release();
    expect(await m.rounds()).toEqual([
      { round_no: 1, status: "packing", parcels: 2 },
      { round_no: 2, status: "packing", parcels: 1 },
    ]);
    expect(await m.copiesOf("Student 990501")).toBe(2);
    const access = async (id: string) => (await m.q("select public.post_round_access($1) as a", [id]))[0].a.round_no;
    expect([await access(one), await access(second)]).toEqual([1, 2]);

    // Cancelling round 2 changes nothing in round 1. Its number is not used again, its labels may be printed.
    await m.q("select public.post_round_cancel($1)", [second]);
    const three = await m.next();
    await three.add([m.student(990501), m.student(990503)]);
    expect((await three.preview()).totals).toMatchObject({ parcels: 1, done: 1 });
    await three.release();
    expect(await m.rounds()).toEqual([
      { round_no: 1, status: "packing", parcels: 2 },
      { round_no: 2, status: "cancelled", parcels: 0 },
      { round_no: 3, status: "packing", parcels: 1 },
    ]);
  });

  test("the packing team goes on to the next round, and sees only its own rounds with what is left on each", async () => {
    const m = await month();
    await m.first.add([m.student(990521), m.student(990522)]);
    const one = await m.first.release();
    const packer: Actor = { kind: "user", id: await createPerson(db, { pageAccess: { post_pack: "edit" } }), aal: "aal2" };
    const other: Actor = { kind: "user", id: await createPerson(db, { pageAccess: { post_pack: "edit" } }), aal: "aal2" };
    await actAs(db, poster);
    await m.q("select public.post_round_assign($1, $2, 'pack')", [one, packer.id]);
    const rounds = async () => (await db.query(`select public.post_month_rounds($1, ${MONTH}) as x`, [m.batch])).rows[0].x;
    expect(await rounds()).toMatchObject({ next: 2, preparing: false });

    const two = await m.next();
    await two.add([m.student(990523)]);
    expect(await rounds()).toMatchObject({ next: 2, preparing: true });
    const second = await two.release();
    const both = [
      { id: one, round_no: 1, status: "packing", parcels: 2, to_pack: 2, to_label: 2 },
      { id: second, round_no: 2, status: "packing", parcels: 1, to_pack: 1, to_label: 1 },
    ];
    expect(await rounds()).toMatchObject({ next: 3, preparing: false, rounds: both });

    await actAs(db, packer);
    expect((await db.query("select public.post_my_rounds() as x")).rows[0].x.map((r: { round_no: number }) => r.round_no)).toEqual([1, 2]);
    expect(await rounds()).toMatchObject({ preparing: false, rounds: both });
    await actAs(db, other);
    expect((await rounds()).rounds).toEqual([]);
  });

  test("a student of round 1 who joined another class gets only that class's tutes", async () => {
    const m = await month();
    await m.first.add([m.student(990504), m.student(990505)]);
    await m.first.release();
    const paper = await m.newClass("Paper Class");
    await m.tute(paper.cls, "Paper set");
    const two = await m.next();
    await two.add([m.student(990504), m.student(990505)]);
    await two.add([m.student(990504), m.student(990506)], paper.card);
    const p = await two.preview();
    expect([p.totals.parcels, p.totals.books, p.blockers]).toEqual([2, 2, []]);
    const sent = new Map((await two.earlier()).sent.map((r) => [r.row_id, r]));
    expect(sent.get((await two.row("Student 990504")).id)).toMatchObject({ covered: true, more: true });
    expect(sent.get((await two.row("Student 990505")).id)).toMatchObject({ covered: true, more: false });
    expect(sent.get((await two.row("Student 990504", paper.card)).id)).toMatchObject({ covered: false, more: true });
  });

  test("a label fixed in round 1 stays fixed, and a finished student raises no questions", async () => {
    const m = await month();
    const bad = m.student(990507, { address: "", description: "27GRF.P" });
    await m.first.add([bad, m.student(990508)]);
    expect(issues(await m.first.preview(), "address")).toBe(1);
    await m.q("select public.post_draft_row_save($1, $2::jsonb)", [
      (await m.first.row("Student 990507")).id,
      JSON.stringify({ address: "No 7, Fixed Road", address_ok: true, sets: 2 }),
    ]);
    await m.first.release();
    const two = await m.next();
    await two.add([bad, m.student(990508, { address: "" }), m.student(990509, { address: "" })]);
    expect(await two.row("Student 990507")).toMatchObject({ address: "No 7, Fixed Road", address_ok: true, sets: 2 });
    // 990508 has a new, empty address but nothing left to send. Only the new student is asked about.
    expect((await two.preview()).blockers).toEqual([{ row_id: (await two.row("Student 990509")).id, issue: "address" }]);
  });
});

describe("is this the same student", () => {
  /** Round 1 is packing with student 990511. Round 2's list has them under another phone number. */
  const changedPhone = async () => {
    const m = await month();
    await m.first.add([m.student(990511)]);
    await m.first.release();
    const two = await m.next();
    await two.add([m.student(990511, { mobile1: "0771111111", phone1: "0771111111" }), m.student(990512)]);
    return { m, two };
  };

  test("a changed phone number asks, and release waits for the answer", async () => {
    const { m, two } = await changedPhone();
    const { ask } = await two.earlier();
    expect(ask).toHaveLength(1);
    expect(ask[0]).toMatchObject({ row_id: (await two.row("Student 990511")).id, round_no: 1, tray: 1, slot: 1, name: "Student 990511", phone1: "0770990511" });
    expect(issues(await two.preview(), "sent-before")).toBe(1);
    await expect(two.release()).rejects.toThrow("still need");

    await two.answer("Student 990511", ask[0].key, true);
    expect([(await two.preview()).totals.parcels, (await two.earlier()).ask]).toEqual([1, []]);
    expect(await m.listed()).toEqual(["Student 990511", "Student 990512"]);

    // Undo asks again, and a different student gets a parcel.
    await two.answer("Student 990511", ask[0].key, null);
    expect((await two.earlier()).ask).toHaveLength(1);
    await two.answer("Student 990511", ask[0].key, false);
    expect((await two.earlier()).ask).toEqual([]);
    expect((await two.preview()).totals.parcels).toBe(2);
    await two.release();
    expect(await m.copiesOf("Student 990511")).toBe(4);
  });

  test("the answer is remembered by the next rounds", async () => {
    const { m, two } = await changedPhone();
    await two.answer("Student 990511", (await two.earlier()).ask[0].key, true);
    await two.release();
    const three = await m.next();
    await three.add([m.student(990511), m.student(990512), m.student(990513)]);
    expect((await three.preview()).totals).toMatchObject({ parcels: 1, done: 2 });
    // And under the second number, which round 2 had.
    await three.add([m.student(990511, { mobile1: "0771111111", phone1: "0771111111" }), m.student(990513)]);
    expect([(await three.preview()).totals.parcels, (await three.earlier()).ask]).toEqual([1, []]);
    await three.release();
    expect(await m.copiesOf("Student 990511")).toBe(2);
  });

  test("two people behind one number are asked about one after the other", async () => {
    const m = await month();
    const shared = { mobile1: "0772222222", phone1: "0772222222" };
    await m.first.add([m.student(990514, shared), m.student(990515, shared)]);
    await m.first.release();
    const two = await m.next();
    await two.add([m.student(990515, { ...shared, name: "S 990515", display_name: "S 990515" })]);
    const seen: string[] = [];
    for (let i = 0; i < 2; i++) {
      const [q] = (await two.earlier()).ask;
      seen.push(q.name);
      await two.answer("S 990515", q.key, false);
    }
    expect(seen.sort()).toEqual(["Student 990514", "Student 990515"]);
    expect((await two.earlier()).ask).toEqual([]);
  });

  test("a name alone is never enough, and two Student IDs are two students", async () => {
    const m = await month();
    const none = { mobile1: "", phone1: null };
    const twin = { name: "Student Twin", display_name: "Student Twin", mobile1: "0773333333", phone1: "0773333333" };
    await m.first.add([m.student(990516, none), m.student(990517, { ...twin, stable_key: "990517" })]);
    await m.first.release();
    const two = await m.next();
    // The same name at another address, with no number: a new student. At the same address: a question.
    await two.add([m.student(990516, { ...none, address: "No 1, Other Road" }), m.student(990518, { ...twin, stable_key: "990518", address: "No 2, Other Road" })]);
    expect((await two.preview()).totals).toMatchObject({ parcels: 2, done: 0 });
    // Same number, so a person still looks at it.
    expect((await two.earlier()).ask.map((q) => q.name)).toEqual(["Student Twin"]);
    await two.add([m.student(990516, none)]);
    expect((await two.earlier()).ask.map((q) => q.name)).toEqual(["Student 990516"]);
  });

  test("calling two classes different students never forgets round 1", async () => {
    const m = await month();
    await m.first.add([m.student(990519)]);
    await m.first.release();
    const paper = await m.newClass("Paper Class");
    await m.tute(paper.cls, "Paper set");
    const two = await m.next();
    await two.add([m.student(990519)]);
    await two.add([m.student(990519)], paper.card);
    const ids = [(await two.row("Student 990519")).id, (await two.row("Student 990519", paper.card)).id];
    for (const same of [true, false]) {
      await m.q("select public.post_draft_same_learner($1, $2::uuid[], $3)", [two.draft, ids, same]);
      expect((await two.preview()).totals).toMatchObject({ parcels: 1, books: 1 });
    }
  });

  test("late November money in a December list is known from November's round", async () => {
    const m = await month();
    await m.own(`update public.post_drafts set month = ${NOV} where id = $1`, [m.draft]);
    await m.tute(m.cls, "November", [NOV]);
    await m.first.add([m.student(990520, { content_month: m.nov })]);
    await m.first.release();
    const december = await m.next();
    await december.add([m.student(990520, { content_month: m.nov }), m.student(990521)]);
    expect((await december.preview()).totals).toMatchObject({ parcels: 1, done: 1 });
    expect((await december.earlier()).sent).toMatchObject([{ month: m.nov, covered: true }]);
    await december.release();
    expect((await m.rounds()).map((r) => r.round_no)).toEqual([1, 1]);
  });
});

describe("removing a round before packing", () => {
  test("its students leave the month's list, and Undo brings them back", async () => {
    const m = await month();
    await m.first.add([m.student(990531)]);
    await m.first.release();
    const paper = await m.newClass("Paper Class");
    await m.tute(paper.cls, "Paper set");
    const two = await m.next();
    await two.add([m.student(990531), m.student(990532)]);
    await two.add([m.student(990533)], paper.card);
    const remove = "select public.post_top_up_remove($1)";
    const restore = "select public.post_top_up_restore($1)";
    const lists = async () => (await m.own(`select count(*)::int as n from public.post_month_lists where card_id = $1`, [paper.card]))[0].n;

    await m.q(remove, [two.draft]);
    expect([await m.listed(), await lists()]).toEqual([["Student 990531"], 0]);
    await actAs(db, viewer);
    expect(await outcome(db, restore, [two.draft])).toBe("42501");
    await actAs(db, poster);
    await m.q(restore, [two.draft]);
    expect([await m.listed(), await m.listed(paper.card)]).toEqual([["Student 990531", "Student 990532"], ["Student 990533"]]);
    expect(await outcome(db, restore, [two.draft])).toBe("P0001");

    // Not while another round is being prepared.
    await m.q(remove, [two.draft]);
    expect((await m.next()).draft).not.toBe(two.draft);
    expect(await outcome(db, restore, [two.draft])).toBe("P0001");
  });

  test("only people who prepare Speed Post answer, and only about a student of this batch", async () => {
    const m = await month();
    await m.first.add([m.student(990534)]);
    const { id } = await m.first.row("Student 990534");
    const answer = "select public.post_draft_sent_before($1, 'row:made-up', true)";
    expect(await outcome(db, answer, [id])).toBe("P0001");
    await actAs(db, viewer);
    expect(await outcome(db, answer, [id])).toBe("42501");
    expect(await outcome(db, "select public.post_draft_earlier($1)", [m.draft])).toBe("ok");
  });
});
