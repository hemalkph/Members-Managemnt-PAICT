// A/L Results "Check again": editors send saved results back to be collected again.
// The result is cleared, the student goes back to whoever it is assigned to (first in their
// queue) or to the open pool, and who the student is, their index and consent stay.
// A copy of each cleared result is kept, so undo can bring it back unless newer work was saved.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270209000119_al_check_again_undo.sql";
const HELPERS_MIGRATION = "supabase/migrations/20270206000116_al_helpers.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let editor: Person;
let viewer: Person;
let helper: Person;
let batch = "";
let other = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal1",
});

// A saved doenets result, assigned to someone or not.
const found = async (campaign: string, key: number, assignedTo: string | null) =>
  (
    await q(
      `insert into public.al_students (campaign_id, student_key, full_name, assigned_to, assigned_at, check_status,
         result_source, exam_index_number, doe_name, stream, ict_grade, subjects, general_english_grade,
         common_general_test, z_score, district_rank, island_rank, result_summary, raw_result_paste,
         result_verified, checked_by, checked_at, consent_at, followup_notes)
       values ($1, $2, 'Student Example', $3, case when $3::uuid is null then null else now() end, 'found',
         'doenets_paste', '9900011', 'S EXAMPLE', 'Physical Science', 'A', '[{"name":"ICT","grade":"A"}]', 'B',
         '55', 1.2345, 14, 285, 'A B C', 'Z-Score 1.2345', true, $4, now(), now(), 'Called once')
       returning id`,
      [campaign, `nic:${key}`, assignedTo, editor.id],
    )
  )[0].id as string;

const checkAgain = async (who: Actor, campaign: string, ids: string[]) => {
  await as(who);
  return (await q("select public.al_students_check_again($1, $2::uuid[]) as n", [campaign, ids]))[0].n as number;
};

const undo = async (who: Actor, campaign: string, ids: string[]) => {
  await as(who);
  return (await q("select public.al_students_undo_check_again($1, $2::uuid[]) as r", [campaign, ids]))[0].r;
};
const student = async (id: string) => {
  await asOwner(db);
  return (await q("select * from public.al_students where id = $1", [id]))[0];
};

beforeAll(async () => {
  db = await session();
  // al-results.test.ts re-runs the first A/L migration, which brings back the claim rule from
  // before helpers. Load today's rule so the queue test doesn't depend on which file ran first.
  await asOwner(db);
  await db.query(readFileSync(HELPERS_MIGRATION, "utf8"));
  editor = await person({ pageAccess: { al_results: "edit" }, name: "Editor Example" });
  viewer = await person({ pageAccess: { al_results: "view" }, name: "Viewer Example" });
  helper = await person({ name: "Helper Example" });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2036, 'Check again 2036') returning id"))[0].id;
  other = (await q("insert into public.al_campaigns (exam_year, title) values (2037, 'Other 2037') returning id"))[0].id;
  await q("insert into public.al_helpers (campaign_id, user_id) values ($1, $2)", [batch, helper.id]);
});

afterAll(async () => {
  await db.end();
});

describe("A/L Results check again", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("clears the result and keeps who the student is", async () => {
    await asOwner(db);
    const mine = await found(batch, 990101, helper.id);
    const open = await found(batch, 990102, null);

    expect(await checkAgain(editor, batch, [mine, open])).toBe(2);

    await asOwner(db);
    const rows = await q("select * from public.al_students where id = any($1::uuid[]) order by student_key", [[mine, open]]);
    for (const r of rows) {
      expect(r).toMatchObject({
        result_source: null,
        doe_name: "",
        stream: "",
        ict_grade: "",
        subjects: [],
        general_english_grade: "",
        common_general_test: "",
        z_score: null,
        district_rank: null,
        island_rank: null,
        result_summary: "",
        raw_result_paste: "",
        result_verified: false,
        checked_by: null,
        checked_at: null,
        // Kept, so running the result again is quick and consent isn't asked twice.
        exam_index_number: "9900011",
        followup_notes: "Called once",
      });
      expect(r.consent_at).not.toBeNull();
    }
    // The assigned one waits for its person, the other goes back to the open pool.
    expect(rows[0]).toMatchObject({ check_status: "in_progress", assigned_to: helper.id });
    expect(rows[1]).toMatchObject({ check_status: "pending", assigned_to: null });
  });

  test("comes first in the assigned person's queue", async () => {
    await asOwner(db);
    const id = await found(batch, 990103, helper.id);
    await checkAgain(editor, batch, [id]);
    await as(helper);
    const picked = (await q("select public.al_student_claim_next($1, 'all') as id", [batch]))[0].id;
    // An earlier reset student of the same helper may come first; both are theirs and waiting.
    await asOwner(db);
    const p = (await q("select assigned_to, check_status from public.al_students where id = $1", [picked]))[0];
    expect(p).toEqual({ assigned_to: helper.id, check_status: "in_progress" });
  });

  test("leaves other batches and students with nothing to redo alone", async () => {
    await asOwner(db);
    const elsewhere = await found(other, 990104, null);
    const waiting = (
      await q("insert into public.al_students (campaign_id, student_key, full_name) values ($1, 'nic:990105', 'Student Example') returning id", [batch])
    )[0].id;

    expect(await checkAgain(editor, batch, [elsewhere, waiting])).toBe(0);

    await asOwner(db);
    const r = (await q("select check_status, ict_grade from public.al_students where id = $1", [elsewhere]))[0];
    expect(r).toEqual({ check_status: "found", ict_grade: "A" });
  });

  test("only A/L editors can do it", async () => {
    await asOwner(db);
    const id = await found(batch, 990106, helper.id);
    for (const who of [helper, viewer]) {
      await as(who);
      expect(await outcome(db, "select public.al_students_check_again($1, $2::uuid[])", [batch, [id]])).toBe("42501");
    }
    await as({ kind: "anon" });
    expect(await outcome(db, "select public.al_students_check_again($1, $2::uuid[])", [batch, [id]])).not.toBe("ok");
  });

  test("each reset is logged on the batch", async () => {
    await asOwner(db);
    const rows = await q(
      "select action, summary from public.activity_log where entity_id = $1 and action = 'al_results.check_again'",
      [batch],
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].summary).toMatch(/check/i);
  });

  test("undo brings back exactly what was there", async () => {
    await asOwner(db);
    const id = await found(batch, 990107, helper.id);
    const before = await student(id);
    await checkAgain(editor, batch, [id]);
    expect((await student(id)).result_reset_at).not.toBeNull();

    expect(await undo(editor, batch, [id])).toEqual({ restored: 1, skipped: 0 });
    const after = await student(id);
    expect({ ...after, updated_at: null }).toEqual({ ...before, updated_at: null });
    // Nothing left to undo the second time.
    expect(await undo(editor, batch, [id])).toEqual({ restored: 0, skipped: 1 });
  });

  test("undo leaves newer work alone", async () => {
    await asOwner(db);
    const redone = await found(batch, 990108, null);
    const missing = await found(batch, 990109, null);
    const waiting = await found(batch, 990110, null);
    await checkAgain(editor, batch, [redone, missing, waiting]);
    await asOwner(db);
    await q("update public.al_students set check_status = 'found', result_source = 'manual', ict_grade = 'C' where id = $1", [redone]);
    await q("update public.al_students set check_status = 'not_found' where id = $1", [missing]);

    expect(await undo(editor, batch, [redone, missing, waiting])).toEqual({ restored: 1, skipped: 2 });
    expect(await student(redone)).toMatchObject({ check_status: "found", ict_grade: "C" });
    expect(await student(missing)).toMatchObject({ check_status: "not_found", ict_grade: "" });
    expect(await student(waiting)).toMatchObject({ check_status: "found", ict_grade: "A" });
  });

  test("undo only ever brings back the latest reset", async () => {
    await asOwner(db);
    const id = await found(batch, 990111, null);
    await checkAgain(editor, batch, [id]);
    await asOwner(db);
    await q("update public.al_students set check_status = 'found', result_source = 'manual', ict_grade = 'B' where id = $1", [id]);
    await checkAgain(editor, batch, [id]);
    expect(await undo(editor, batch, [id])).toEqual({ restored: 1, skipped: 0 });
    expect(await student(id)).toMatchObject({ ict_grade: "B", result_source: "manual" });

    // Emptied by hand afterwards: the first, older reset must not come back.
    await q("update public.al_students set check_status = 'pending', result_source = null, ict_grade = '' where id = $1", [id]);
    expect(await undo(editor, batch, [id])).toEqual({ restored: 0, skipped: 1 });
    expect((await student(id)).ict_grade).toBe("");
  });

  test("undo works when the person who checked it is gone", async () => {
    await asOwner(db);
    const id = await found(batch, 990112, null);
    await checkAgain(editor, batch, [id]);
    await asOwner(db);
    await q("update public.al_result_resets set previous = previous || jsonb_build_object('checked_by', gen_random_uuid()) where student_id = $1", [id]);
    expect(await undo(editor, batch, [id])).toEqual({ restored: 1, skipped: 0 });
    expect(await student(id)).toMatchObject({ ict_grade: "A", checked_by: null });
  });

  test("undo stays in its batch, is for editors only, and is logged", async () => {
    await asOwner(db);
    const id = await found(batch, 990113, helper.id);
    await checkAgain(editor, batch, [id]);
    expect(await undo(editor, other, [id])).toEqual({ restored: 0, skipped: 0 });
    for (const who of [helper, viewer]) {
      await as(who);
      expect(await outcome(db, "select public.al_students_undo_check_again($1, $2::uuid[])", [batch, [id]])).toBe("42501");
    }
    await as({ kind: "anon" });
    expect(await outcome(db, "select public.al_students_undo_check_again($1, $2::uuid[])", [batch, [id]])).toBe("42501");
    await undo(editor, batch, [id]);
    await asOwner(db);
    const log = await q("select summary from public.activity_log where entity_id = $1 and action = 'al_results.check_again_undo'", [batch]);
    expect(log.length).toBeGreaterThan(0);
  });

  test("the kept copies can't be read or changed directly", async () => {
    for (const who of [editor, viewer, helper, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, "select * from public.al_result_resets")).toBe("42501");
      expect(await outcome(db, "delete from public.al_result_resets")).toBe("42501");
    }
  });
});
