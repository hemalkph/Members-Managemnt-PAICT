// A/L results: who can import and assign, replace-mode imports keep worked-on students,
// a student keyed by phone keeps one row when their NIC arrives, and the public form
// needs consent, limits repeat sends and stores only clean subjects.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270108000087_al_results.sql";

let db: pg.Client;
let admin: Actor;
let editor: Actor;
let viewer: Actor;
let viewerId = "";
let editorId = "";
let campaign = "";
let token = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const importSql = "select public.al_campaign_import($1, 'file.csv', 0, 0, $2::jsonb, $3, $4, $5) as n";
const row = (key: string, name: string, extra: Record<string, unknown> = {}) => ({ student_key: key, full_name: name, ...extra });
const runImport = (rows: unknown[], mode = "upsert", finalize = true, importId: string | null = randomUUID()) =>
  q(importSql, [campaign, JSON.stringify(rows), mode, finalize, importId]);
const keys = async () => {
  await asOwner(db);
  return (await q("select student_key from public.al_students where campaign_id = $1 order by student_key", [campaign])).map(
    (r) => r.student_key,
  );
};
const submit = (payload: Record<string, unknown>) =>
  q("select * from public.al_public_submit($1, $2::jsonb)", [token, JSON.stringify(payload)]);
const goodPayload = (phone: string) => ({
  student_name: "Kamal Perera",
  phone,
  phone_norm: phone,
  exam_index_number: "1234567",
  consent: true,
});

// The rerun below swaps in an older has_page; the newest goes back once this file is done.
let newestHasPage = "";

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  newestHasPage = (await db.query("select pg_get_functiondef('public.has_page(text, boolean)'::regprocedure) as d"))
    .rows[0].d;
  admin = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  editorId = await createPerson(db, { pageAccess: { al_results: "edit" } });
  editor = { kind: "user", id: editorId, aal: "aal2" };
  viewerId = await createPerson(db, { pageAccess: { al_results: "view" } });
  viewer = { kind: "user", id: viewerId, aal: "aal2" };
  await asOwner(db);
  [{ id: campaign, public_token: token }] = await q(
    "insert into public.al_campaigns (exam_year, title) values (2031, 'Test 2031 A/L') returning id, public_token",
  );
});
afterAll(async () => {
  await asOwner(db);
  await db.query(newestHasPage);
  await db.end();
});

describe("A/L results", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("anon and view-only members can't import", async () => {
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, importSql, [campaign, "[]", "upsert", true, randomUUID()])).toBe("42501");
    await actAs(db, viewer);
    expect(await outcome(db, importSql, [campaign, "[]", "upsert", true, randomUUID()])).toBe("42501");
  });

  test("an import needs an import id", async () => {
    await actAs(db, editor);
    expect(await outcome(db, importSql, [campaign, "[]", "upsert", true, null])).toBe("P0001");
  });

  test("replace mode removes only untouched students, and only at the last batch", async () => {
    await actAs(db, admin);
    await runImport([row("nic:200100000001", "Old untouched"), row("nic:200100000002", "Old worked on"), row("nic:200100000003", "Stays")]);
    await asOwner(db);
    await q("update public.al_students set check_status = 'called' where student_key = 'nic:200100000002'");

    await actAs(db, admin);
    const id = randomUUID();
    await runImport([row("nic:200100000003", "Stays")], "replace", false, id);
    expect(await keys()).toEqual(["nic:200100000001", "nic:200100000002", "nic:200100000003"]);

    await actAs(db, admin);
    await runImport([row("nic:200100000004", "New")], "replace", true, id);
    expect(await keys()).toEqual(["nic:200100000002", "nic:200100000003", "nic:200100000004"]);
  });

  test("a student keyed by phone keeps one row when their NIC arrives", async () => {
    await actAs(db, admin);
    await runImport([row("wa:94771234567:nimal", "Nimal Silva", { nic: "200212345678", nic_status: "invalid", whatsapp_norm: "94771234567" })]);
    await asOwner(db);
    const [{ id }] = await q("select id from public.al_students where student_key = 'wa:94771234567:nimal'");
    await q("update public.al_students set followup_notes = 'Called once' where id = $1", [id]);

    await actAs(db, admin);
    await runImport([row("nic:200212345678", "Nimal Silva", { nic: "200212345678", nic_status: "valid" })]);
    await asOwner(db);
    const rows = await q("select id, followup_notes from public.al_students where full_name = 'Nimal Silva'");
    expect(rows).toEqual([{ id, followup_notes: "Called once" }]);
  });

  test("students go only to members who can edit A/L Results", async () => {
    await asOwner(db);
    const [{ id }] = await q("select id from public.al_students where student_key = 'nic:200100000003'");
    await actAs(db, admin);
    expect(await outcome(db, "select public.al_students_assign($1, array[$2]::uuid[], $3)", [campaign, id, viewerId])).toBe("P0001");
    expect((await q("select public.al_students_assign($1, array[$2]::uuid[], $3) as n", [campaign, id, editorId]))[0].n).toBe(1);
    const team = (await q("select id from public.al_results_team()")).map((r) => r.id);
    expect(team).toContain(editorId);
    expect(team).not.toContain(viewerId);
  });

  test("claim next returns your own half-done student before a new one", async () => {
    await asOwner(db);
    const [{ id: mine }] = await q(
      "update public.al_students set assigned_to = $1, check_status = 'in_progress' where student_key = 'nic:200100000004' returning id",
      [editorId],
    );
    await actAs(db, editor);
    const [{ id }] = await q("select public.al_student_claim_next($1, 'all') as id", [campaign]);
    expect(id).toBe(mine);

    // With nothing half-done, a student already assigned to you comes before an unassigned one.
    await asOwner(db);
    await q("update public.al_students set check_status = 'found', consent_at = now() where id = $1", [mine]);
    const [{ id: assigned }] = await q(
      "select id from public.al_students where student_key = 'nic:200100000003' and assigned_to = $1",
      [editorId],
    );
    await actAs(db, editor);
    const [{ id: next }] = await q("select public.al_student_claim_next($1, 'all') as id", [campaign]);
    expect(next).toBe(assigned);
  });

  test("approving a form keeps a result already checked on doenets.lk", async () => {
    await asOwner(db);
    const [{ id: student }] = await q(
      `update public.al_students set check_status = 'found', result_source = 'doenets_paste', ict_grade = 'B',
         z_score = 0.9, consent_at = now(), whatsapp_norm = '94770000009'
       where student_key = 'nic:200100000002' returning id`,
    );
    await actAs(db, { kind: "anon" });
    const [{ submission_id }] = await submit({ ...goodPayload("94770000009"), ict_grade: "A", z_score: "2.5" });
    await actAs(db, editor);
    await q("select public.al_submission_approve($1, $2, false, '')", [submission_id, student]);
    await asOwner(db);
    const [s] = await q("select ict_grade, z_score::text, result_source from public.al_students where id = $1", [student]);
    expect(s).toEqual({ ict_grade: "B", z_score: "0.9000", result_source: "doenets_paste" });
    const [{ status }] = await q("select status from public.al_result_submissions where id = $1", [submission_id]);
    expect(status).toBe("approved");
  });

  test("the public form needs consent", async () => {
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.al_public_submit($1, $2::jsonb)", [token, JSON.stringify({ ...goodPayload("94770000001"), consent: false })])).toBe("P0001");
    const [res] = await submit(goodPayload("94770000001"));
    expect(res.submission_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("one number can send at most three times a day", async () => {
    await actAs(db, { kind: "anon" });
    await submit(goodPayload("94770000002"));
    await submit(goodPayload("94770000002"));
    await submit(goodPayload("94770000002"));
    expect(await outcome(db, "select * from public.al_public_submit($1, $2::jsonb)", [token, JSON.stringify(goodPayload("94770000002"))])).toBe("P0001");
  });

  test("only name and grade are kept for each subject", async () => {
    await actAs(db, { kind: "anon" });
    const [{ submission_id }] = await submit({
      ...goodPayload("94770000003"),
      subjects: [{ name: "ICT", grade: "a", junk: "x".repeat(5000) }, "not an object"],
    });
    await asOwner(db);
    const [{ subjects, consent }] = await q("select subjects, consent from public.al_result_submissions where id = $1", [submission_id]);
    expect(subjects).toEqual([{ name: "ICT", grade: "A" }]);
    expect(consent).toBe(true);
  });

  test("a submission can be reviewed only once, and approval records consent", async () => {
    await actAs(db, { kind: "anon" });
    const [{ submission_id }] = await submit(goodPayload("94770000004"));
    await actAs(db, editor);
    const [{ id: student }] = await q("select public.al_submission_approve($1, null, true, '') as id", [submission_id]);
    expect(await outcome(db, "select public.al_submission_approve($1, null, true, '')", [submission_id])).toBe("P0001");
    expect(await outcome(db, "select public.al_submission_reject($1, '')", [submission_id])).toBe("P0001");
    await asOwner(db);
    const [s] = await q("select consent_at is not null as consent, result_source from public.al_students where id = $1", [student]);
    expect(s).toEqual({ consent: true, result_source: "student_submission" });
  });
});
