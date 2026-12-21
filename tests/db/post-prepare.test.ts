// Prepare post reads: the month overview, review rows in pages and one-click clean confirmation.
// Made-up students from 990301.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createPerson, outcome, session, type Actor } from "./helpers";
import { MONTH, postScenario, type Row } from "./post-fixtures";

let db: pg.Client;
let poster: Actor;
let viewer: Actor;

type Page = { rows: { id: string; source: { name: string }; matches: string[]; needs_fix: boolean; cursor: string }[]; next: string | null };

beforeAll(async () => {
  db = await session();
  poster = { kind: "user", id: await createPerson(db, { pageAccess: { post: "edit", tutes: "edit", fee_reminders: "edit" } }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { pageAccess: { post: "view" } }), aal: "aal2" };
});

afterAll(() => db.end());

async function scenario() {
  const s = await postScenario(db, poster);
  const a = await s.newClass("Grand Revision");
  const b = await s.newClass("08 Month Revision");
  await s.tute(a.cls, "GR guide");
  /** Stage and apply without confirming, as a fresh upload looks. */
  const raw = async (card: string, rows: Row[]) => {
    const up = (await s.q("select public.post_draft_stage($1, $2, 'list.csv', $3::jsonb) as id", [s.draft, card, JSON.stringify(rows)]))[0].id;
    await s.q("select public.post_draft_apply($1, $2, $3)", [s.draft, up, await s.revision()]);
  };
  const overview = async () => (await s.q(`select public.post_draft_overview($1, ${MONTH}) as o`, [s.batch]))[0].o;
  const page = async (filter = "all", after: string | null = null, limit = 50, search: string | null = null) =>
    (await s.q("select public.post_draft_rows_page($1, $2, null, $3, $4, $5) as p", [s.draft, filter, search, after, limit]))[0].p as Page;
  return { ...s, a, b, raw, overview, page };
}

describe("overview", () => {
  test("cards, sets, counts and free stock; nothing before a draft", async () => {
    const s = await scenario();
    await s.raw(s.a.card, [
      s.row(990301, { phone1: "0771111111" }),
      s.row(990302, { issues: ["vague-city"] }),
      s.row(990303, { new_student: true }),
    ]);
    await s.raw(s.b.card, [s.row(990304, { phone1: "0771111111", name: "Student 990301" })]);

    const o = await s.overview();
    expect(o.draft).toMatchObject({ id: s.draft, state: "open", kind: "main" });
    const gr = o.cards.find((c: { id: string }) => c.id === s.a.card);
    expect(gr).toMatchObject({ rows: 3, new_students: 1, new_pending: 1, held: 0, base_explicit: false, file_name: "list.csv" });
    expect(gr.base.map((t: { qty: number }) => t.qty)).toEqual([1]);
    expect(o.counts).toMatchObject({ rows: 4, clean: 3, overlaps: 2, new: 1 });
    expect(o.stock).toHaveLength(1);

    // Answering "not the same learner" stops the pair showing.
    const pair = (await s.page("matches")).rows.map((r) => r.id);
    expect(pair).toHaveLength(2);
    await s.q("select public.post_draft_same_learner($1, $2::uuid[], false)", [s.draft, pair]);
    expect((await s.overview()).counts.overlaps).toBe(0);

    const other = await postScenario(db, poster);
    const [none] = await s.q(`select public.post_draft_overview($1, (${MONTH} + interval '1 month')::date) as o`, [other.batch]);
    expect(none.o).toMatchObject({ draft: null, pilot: false, counts: null });
  });

  test("a viewer can read but not confirm", async () => {
    const s = await scenario();
    await s.raw(s.a.card, [s.row(990311)]);
    await actAs(db, viewer);
    expect(await outcome(db, `select public.post_draft_overview($1, ${MONTH})`, [s.batch])).toBe("ok");
    expect(await outcome(db, "select public.post_draft_confirm_clean($1)", [s.draft])).toBe("42501");
    await actAs(db, poster);
  });
});

describe("rows", () => {
  test("pages walk every row once in card order; filters and search narrow them", async () => {
    const s = await scenario();
    await s.raw(s.b.card, [s.row(990321), s.row(990322, { new_student: true })]);
    await s.raw(s.a.card, [s.row(990323), s.row(990324), s.row(990325, { issues: ["no-address"], address: "" })]);
    const seen: string[] = [];
    let after: string | null = null;
    do {
      const p: Page = await s.page("all", after, 2);
      seen.push(...p.rows.map((r) => r.source.name));
      after = p.next;
    } while (after);
    // Cards in the order they were made: Grand Revision first.
    expect(seen).toEqual(["Student 990323", "Student 990324", "Student 990325", "Student 990321", "Student 990322"]);
    expect((await s.page("new")).rows.map((r) => r.source.name)).toEqual(["Student 990322"]);
    expect((await s.page("all", null, 50, "990324")).rows).toHaveLength(1);

    // One click confirms the four clean rows; the one with no address waits.
    expect((await s.q("select public.post_draft_confirm_clean($1) as n", [s.draft]))[0].n).toBe(4);
    const issues = (await s.page("issues")).rows;
    expect(issues.map((r) => [r.source.name, r.needs_fix])).toEqual([["Student 990325", true]]);
  });
});
