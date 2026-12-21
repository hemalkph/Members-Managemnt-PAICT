// A/L Results helpers: members added to one batch from the page itself. They see only the
// students claimed by or assigned to them, add results through one function, and every admin
// action stays closed to them.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270206000116_al_helpers.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let manager: Person;
let viewer: Person;
let helper: Person;
let outsider: Person;
let adminX: Person;
let batch = "";
let otherBatch = "";
const mine: string[] = [];
const free: string[] = [];

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal1",
});
let nextKey = 990001;
const student = async (campaign: string, assignedTo: string | null, status = "pending") => {
  await asOwner(db);
  const rows = await q(
    `insert into public.al_students (campaign_id, student_key, full_name, assigned_to, assigned_at, check_status)
     values ($1, $2, 'Student Example', $3, case when $3::uuid is null then null else now() end, $4) returning id`,
    [campaign, `nic:${nextKey++}`, assignedTo, status],
  );
  return rows[0].id as string;
};
const count = async (who: Actor, sql: string, params: unknown[] = []) => {
  await as(who);
  return Number((await q(sql, params))[0].n);
};
const addHelper = async (who: Actor, campaign: string, user: string) => {
  await as(who);
  return outcome(db, "select public.al_helper_add($1, $2)", [campaign, user]);
};

beforeAll(async () => {
  db = await session();
  manager = await person({ pageAccess: { al_results: "edit" }, name: "Manager Example" });
  viewer = await person({ pageAccess: { al_results: "view" } });
  helper = await person({ name: "Helper Example" });
  outsider = await person();
  adminX = await person({ admin: true });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2033, 'Helpers 2033') returning id"))[0].id;
  otherBatch = (await q("insert into public.al_campaigns (exam_year, title) values (2034, 'Helpers 2034') returning id"))[0]
    .id;
  mine.push(await student(batch, helper.id, "in_progress"), await student(batch, helper.id, "pending"));
  free.push(await student(batch, null), await student(batch, null));
});
afterAll(async () => {
  await db.end();
});

describe("A/L Results helpers: the list and reading", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("manager adds a helper and the helper lists their batch", async () => {
    expect(await addHelper(manager, batch, helper.id)).toBe("ok");
    await as(helper);
    const rows = await q("select * from public.al_my_helper_campaigns()");
    expect(rows.map((r) => r.id)).toEqual([batch]);
    expect(rows[0].title).toBe("Helpers 2033");
  });

  test("adding the same helper twice is fine", async () => {
    expect(await addHelper(manager, batch, helper.id)).toBe("ok");
  });

  test("the change is logged", async () => {
    await asOwner(db);
    const rows = await q("select action from public.activity_log where target_user_id = $1", [helper.id]);
    expect(rows.map((r) => r.action)).toContain("al_helper.added");
  });

  test("viewer, outsider and the helper cannot add helpers", async () => {
    expect(await addHelper(viewer, batch, outsider.id)).toBe("42501");
    expect(await addHelper(outsider, batch, outsider.id)).toBe("42501");
    expect(await addHelper(helper, batch, outsider.id)).toBe("42501");
  });

  test("an admin cannot be added as a helper", async () => {
    expect(await addHelper(manager, batch, adminX.id)).toBe("22023");
  });

  test("a member with A/L Results page access cannot be added as a helper", async () => {
    expect(await addHelper(manager, batch, viewer.id)).toBe("22023");
  });

  test("a helper reads only their own students", async () => {
    expect(await count(helper, "select count(*) as n from public.al_students")).toBe(2);
  });

  test("a helper cannot read campaigns, submissions or the helper list", async () => {
    expect(await count(helper, "select count(*) as n from public.al_campaigns")).toBe(0);
    expect(await count(helper, "select count(*) as n from public.al_result_submissions")).toBe(0);
    await as(helper);
    expect(await outcome(db, "select * from public.al_helpers")).toBe("42501");
  });

  test("nobody can ask whether someone else is a helper", async () => {
    await as(helper);
    expect(await outcome(db, "select public.al_user_is_helper($1, $2)", [batch, helper.id])).toBe("42501");
    expect(await outcome(db, "select public.al_can_work($1, $2)", [helper.id, batch])).toBe("42501");
  });

  test("a helper is refused admin actions", async () => {
    await as(helper);
    expect(await outcome(db, "select public.al_students_assign($1, $2::uuid[], $3)", [batch, free, helper.id])).toBe(
      "42501",
    );
    expect(
      await outcome(db, "select public.al_students_auto_distribute($1, $2::uuid[], 'all', true, false)", [batch, [helper.id]]),
    ).toBe("42501");
    expect(
      await outcome(db, "select public.al_campaign_import($1, 'f.csv', 0, 0, '[]'::jsonb, 'upsert', true, $2)", [
        batch,
        randomUUID(),
      ]),
    ).toBe("42501");
    expect(await outcome(db, "select public.al_submission_approve($1, null, false, '')", [randomUUID()])).toBe("42501");
    expect(await outcome(db, "select public.al_helper_candidates($1)", [batch])).toBe("42501");
    expect(await outcome(db, "select public.al_campaign_team($1)", [batch])).toBe("42501");
    const updated = await db.query("update public.al_students set followup_notes = 'x' where campaign_id = $1", [batch]);
    expect(updated.rowCount).toBe(0);
  });

  test("a helper with a verified two-step factor needs the code", async () => {
    await asOwner(db);
    await q("insert into auth.mfa_factors (user_id) values ($1)", [helper.id]);
    expect(await count(helper, "select count(*) as n from public.al_my_helper_campaigns()")).toBe(0);
    expect(await count(helper, "select count(*) as n from public.al_students")).toBe(0);
    const withCode: Actor = { kind: "user", id: helper.id, aal: "aal2" };
    expect(await count(withCode, "select count(*) as n from public.al_my_helper_campaigns()")).toBe(1);
    expect(await count(withCode, "select count(*) as n from public.al_students")).toBe(2);
    await asOwner(db);
    await q("delete from auth.mfa_factors where user_id = $1", [helper.id]);
  });

  test("an inactive helper sees nothing", async () => {
    const gone = await person();
    expect(await addHelper(manager, batch, gone.id)).toBe("ok");
    await student(batch, gone.id);
    await asOwner(db);
    await q("update public.profiles set is_active = false where id = $1", [gone.id]);
    expect(await count(gone, "select count(*) as n from public.al_students")).toBe(0);
    expect(await count(gone, "select count(*) as n from public.al_my_helper_campaigns()")).toBe(0);
  });

  test("al_campaign_team marks helpers", async () => {
    await as(manager);
    const rows = await q("select * from public.al_campaign_team($1)", [batch]);
    expect(rows.find((r) => r.id === helper.id)?.is_helper).toBe(true);
    expect(rows.find((r) => r.id === manager.id)?.is_helper).toBe(false);
  });

  test("al_helper_candidates leaves out admins, current helpers and anyone with A/L Results page access", async () => {
    await as(manager);
    const ids = (await q("select id from public.al_helper_candidates($1)", [batch])).map((r) => r.id);
    expect(ids).toContain(outsider.id);
    expect(ids).not.toContain(helper.id);
    expect(ids).not.toContain(adminX.id);
    expect(ids).not.toContain(viewer.id);
    expect(ids).not.toContain(manager.id);
  });

  test("a helper of another batch only sees that batch", async () => {
    expect(await addHelper(manager, otherBatch, outsider.id)).toBe("ok");
    expect(await count(outsider, "select count(*) as n from public.al_my_helper_campaigns()")).toBe(1);
    expect(await count(outsider, "select count(*) as n from public.al_students")).toBe(0);
  });
});

describe("A/L Results helpers: claiming and saving", () => {
  const save = async (who: Actor, id: string, result: Record<string, unknown>) => {
    await as(who);
    return outcome(db, "select public.al_helper_save_result($1, $2::jsonb)", [id, JSON.stringify(result)]);
  };
  const saveMessage = async (who: Actor, id: string, result: Record<string, unknown>) => {
    await as(who);
    try {
      await db.query("select public.al_helper_save_result($1, $2::jsonb)", [id, JSON.stringify(result)]);
      return "ok";
    } catch (err) {
      return (err as Error).message;
    }
  };

  test("a helper claims only from the batch they ask for", async () => {
    const theirs = await student(otherBatch, null);
    expect(await addHelper(manager, otherBatch, helper.id)).toBe("ok");
    await as(helper);
    const fromBatch = (await q("select public.al_student_claim_next($1, 'all') as id", [batch]))[0].id;
    expect(mine).toContain(fromBatch);
    const fromOther = (await q("select public.al_student_claim_next($1, 'all') as id", [otherBatch]))[0].id;
    expect(fromOther).toBe(theirs);
  });

  test("a member who is not a helper cannot claim", async () => {
    const nobody = await person();
    await as(nobody);
    expect(await outcome(db, "select public.al_student_claim_next($1, 'all')", [batch])).toBe("42501");
  });

  test("a helper saves a result on their own student", async () => {
    await as(helper);
    const rows = await q("select public.al_helper_save_result($1, $2::jsonb) as at", [
      mine[0],
      JSON.stringify({ check_status: "found", ict_grade: "A", subjects: [{ name: "ICT", grade: "A" }], consent: true }),
    ]);
    expect(rows[0].at).toBeTruthy();
    await asOwner(db);
    const [row] = await q("select checked_by, check_status, ict_grade, result_source, consent_at from public.al_students where id = $1", [
      mine[0],
    ]);
    expect(row.checked_by).toBe(helper.id);
    expect(row.check_status).toBe("found");
    expect(row.ict_grade).toBe("A");
    expect(row.result_source).toBe("manual");
    expect(row.consent_at).toBeTruthy();
  });

  test("a doenets.lk paste is marked verified, a typed result is not", async () => {
    expect(await save(helper, mine[0], { check_status: "found", ict_grade: "A", result_source: "doenets_paste" })).toBe("ok");
    await asOwner(db);
    expect((await q("select result_verified from public.al_students where id = $1", [mine[0]]))[0].result_verified).toBe(true);
    expect(await save(helper, mine[0], { check_status: "found", ict_grade: "A" })).toBe("ok");
    await asOwner(db);
    expect((await q("select result_verified from public.al_students where id = $1", [mine[0]]))[0].result_verified).toBe(false);
  });

  test("a helper can fix a result they already saved", async () => {
    expect(await save(helper, mine[0], { check_status: "found", ict_grade: "B" })).toBe("ok");
    await asOwner(db);
    expect((await q("select ict_grade from public.al_students where id = $1", [mine[0]]))[0].ict_grade).toBe("B");
  });

  test("a called student records the contact time without a result", async () => {
    expect(await save(helper, mine[1], { check_status: "called", followup_notes: "Call back tomorrow" })).toBe("ok");
    await asOwner(db);
    const [row] = await q("select last_contacted_at, checked_by from public.al_students where id = $1", [mine[1]]);
    expect(row.last_contacted_at).toBeTruthy();
    expect(row.checked_by).toBeNull();
  });

  test("a helper cannot save another student", async () => {
    expect(await save(helper, free[0], { check_status: "found", ict_grade: "A", consent: true })).toBe("42501");
  });

  test("a result needs consent", async () => {
    expect(await saveMessage(helper, mine[1], { check_status: "found", ict_grade: "A" })).toBe(
      "Tick that the student agreed to share this result before saving it.",
    );
  });

  test("a helper cannot set NIC, assignment or verified", async () => {
    expect(await save(helper, mine[1], { check_status: "called", nic: "200012345678" })).toBe("22023");
    expect(await save(helper, mine[1], { check_status: "called", assigned_to: helper.id })).toBe("22023");
    expect(await save(helper, mine[1], { check_status: "called", result_verified: true })).toBe("22023");
  });

  test("a helper cannot put a student back in the queue by status", async () => {
    expect(await save(helper, mine[1], { check_status: "pending" })).toBe("22023");
  });

  test("admins can assign and auto-split to helpers", async () => {
    await as(manager);
    expect((await q("select public.al_students_assign($1, $2::uuid[], $3) as n", [batch, free, helper.id]))[0].n).toBe(2);
    expect((await q("select public.al_students_assign($1, $2::uuid[], null) as n", [batch, free]))[0].n).toBe(2);
    const n = (
      await q("select public.al_students_auto_distribute($1, $2::uuid[], 'all', true, false) as n", [batch, [helper.id]])
    )[0].n;
    expect(n).toBeGreaterThanOrEqual(2);
  });

  test("a helper of one batch cannot be handed students of another", async () => {
    const onlyHere = await person();
    expect(await addHelper(manager, otherBatch, onlyHere.id)).toBe("ok");
    await as(manager);
    expect(await outcome(db, "select public.al_students_assign($1, $2::uuid[], $3)", [batch, free, onlyHere.id])).toBe(
      "P0001",
    );
  });

  test("a removed helper's claimed students return to the queue and their next save is refused", async () => {
    const leaving = await person();
    expect(await addHelper(manager, batch, leaving.id)).toBe("ok");
    const claimed = await student(batch, leaving.id, "in_progress");
    const done = await student(batch, leaving.id, "found");
    await as(manager);
    expect((await q("select public.al_helper_remove($1, $2) as n", [batch, leaving.id]))[0].n).toBe(1);
    await asOwner(db);
    const [row] = await q("select assigned_to, check_status from public.al_students where id = $1", [claimed]);
    expect(row).toEqual({ assigned_to: null, check_status: "pending" });
    expect((await q("select check_status from public.al_students where id = $1", [done]))[0].check_status).toBe("found");
    expect(await save(leaving, done, { check_status: "found", ict_grade: "A", consent: true })).toBe("42501");
    expect(await count(leaving, "select count(*) as n from public.al_students")).toBe(0);
  });
});

describe("A/L Results helpers: the live channel", () => {
  const topicOk = async (who: Actor, topic: string) => {
    await as(who);
    return (await q("select public.al_realtime_topic_ok($1) as ok", [topic]))[0].ok as boolean;
  };

  test("the batch channel opens for the A/L team and that batch's helpers only", async () => {
    expect(await topicOk(manager, `al-results:${batch}`)).toBe(true);
    expect(await topicOk(viewer, `al-results:${batch}`)).toBe(true);
    expect(await topicOk(helper, `al-results:${batch}`)).toBe(true);
    const nobody = await person();
    expect(await topicOk(nobody, `al-results:${batch}`)).toBe(false);
  });

  test("other topics and bad ids are refused without an error", async () => {
    expect(await topicOk(manager, "notifications:abc")).toBe(false);
    expect(await topicOk(manager, "al-results:not-a-uuid")).toBe(false);
    expect(await topicOk(manager, `al-results:${batch}x`)).toBe(false);
  });
});
