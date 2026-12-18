// A/L Results opens for members without the two-step code (aal1). Admins still need it,
// and every other page keeps needing it.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270110000089_al_results_without_two_step.sql";

let db: pg.Client;
let campaign = "";
const aal1 = (id: string): Actor => ({ kind: "user", id, aal: "aal1" });

const hasPage = async (actor: Actor, page: string, edit = false) => {
  await actAs(db, actor);
  const { rows } = await db.query("select public.has_page($1, $2) as ok", [page, edit]);
  return rows[0].ok as boolean;
};

// The rerun below swaps in this older has_page; the newest goes back once this file is done.
let newestHasPage = "";

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  newestHasPage = (await db.query("select pg_get_functiondef('public.has_page(text, boolean)'::regprocedure) as d"))
    .rows[0].d;
  ({
    rows: [{ id: campaign }],
  } = await db.query("insert into public.al_campaigns (exam_year, title) values (2032, 'Test 2032 A/L') returning id"));
  await db.query(
    "insert into public.al_students (campaign_id, student_key, full_name) values ($1, 'nic:200200000001', 'Two Step Student')",
    [campaign],
  );
});
afterAll(async () => {
  await asOwner(db);
  await db.query(newestHasPage);
  await db.end();
});

describe("A/L Results without two-step login", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("a member who can edit A/L Results opens and edits it without the code", async () => {
    const editor = aal1(await createPerson(db, { pageAccess: { al_results: "edit", papers: "edit" } }));
    expect(await hasPage(editor, "al_results")).toBe(true);
    expect(await hasPage(editor, "al_results", true)).toBe(true);
    await actAs(db, editor);
    const { rows } = await db.query("select count(*)::int as n from public.al_students where campaign_id = $1", [
      campaign,
    ]);
    expect(rows[0].n).toBe(1);
  });

  test("a member who turned two-step on still needs the code, even for A/L Results", async () => {
    const id = await createPerson(db, { pageAccess: { al_results: "edit" } });
    await asOwner(db);
    await db.query("insert into auth.mfa_factors (user_id) values ($1)", [id]);
    expect(await hasPage(aal1(id), "al_results")).toBe(false);
    await actAs(db, aal1(id));
    const { rows } = await db.query("select count(*)::int as n from public.al_students where campaign_id = $1", [
      campaign,
    ]);
    expect(rows[0].n).toBe(0);
    expect(await hasPage({ kind: "user", id, aal: "aal2" }, "al_results", true)).toBe(true);
  });

  test("other pages still need the code", async () => {
    const editor = aal1(await createPerson(db, { pageAccess: { al_results: "edit", papers: "edit" } }));
    expect(await hasPage(editor, "papers")).toBe(false);
  });

  test("view-only members can look but not edit", async () => {
    const viewer = aal1(await createPerson(db, { pageAccess: { al_results: "view" } }));
    expect(await hasPage(viewer, "al_results")).toBe(true);
    expect(await hasPage(viewer, "al_results", true)).toBe(false);
  });

  test("admins and main admins still need the code", async () => {
    expect(await hasPage(aal1(await createPerson(db, { admin: true })), "al_results")).toBe(false);
    expect(await hasPage(aal1(await createPerson(db, { mainAdmin: true })), "al_results")).toBe(false);
  });

  test("members without the page and visitors get nothing", async () => {
    expect(await hasPage(aal1(await createPerson(db)), "al_results")).toBe(false);
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select public.has_page('al_results')")).toBe("42501");
  });
});
