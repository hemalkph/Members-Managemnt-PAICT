// The calling list inside A/L Results: signed-in editors call and fix calls by the batch's id,
// viewers only look, and the no-login link keeps its own rules.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270213000123_al_calls_team.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let editor: Person;
let viewer: Person;
let member: Person;
let batch = "";
let token = "";
let student = "";
const anon: Actor = { kind: "anon" };
const MINE = randomUUID();
const OTHER = randomUUID();

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const owner = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  return q(sql, params);
};
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal1",
});
const board = async (who: Actor, key = batch, device = MINE) => {
  await as(who);
  return (await q("select public.al_calls_board($1, $2) as b", [key, device]))[0].b;
};
const save = async (who: Actor, id: string, result: string | null = null, key = batch, device = MINE) => {
  await as(who);
  return outcome(db, "select public.al_call_save($1, $2, 'Editor Example', $3, $4, 'call', 0, $5, null, 'First words', false)", [
    key, device, id, student, result,
  ]);
};
const fix = async (who: Actor, id: string, result: string | null, back: string | null = null, note = "", removed = false) => {
  await as(who);
  return outcome(db, "select public.al_call_fix($1, $2, $3, $4, $5)", [id, result, back, note, removed]);
};
const call = async (id: string) => (await owner("select * from public.al_calls where id = $1", [id]))[0];
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

beforeAll(async () => {
  db = await session();
  editor = await person({ pageAccess: { al_results: "edit" }, name: "Editor Example" });
  viewer = await person({ pageAccess: { al_results: "view" }, name: "Viewer Example" });
  member = await person({ name: "Member Example" });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2030, 'Team calls 2030') returning id"))[0].id;
  student = (
    await q(
      `insert into public.al_students (campaign_id, student_key, full_name, mobile, mobile_norm, check_status, z_score)
       values ($1, 'nic:990011', 'Student Example', '0771234567', '94771234567', 'found', 1.5) returning id`,
      [batch],
    )
  )[0].id;
  await as(editor);
  token = (await q("select public.al_progress_link_set($1, true) as t", [batch]))[0].t;
});
beforeEach(async () => {
  await owner("delete from public.al_calls where campaign_id = $1", [batch]);
  await owner("delete from public.al_call_cards where campaign_id = $1", [batch]);
  await owner("update public.al_campaigns set progress_contacts = false, progress_calling = false where id = $1", [batch]);
});
afterAll(async () => {
  await db.end();
});

describe("A/L Results calls for signed-in people", () => {
  test("the migration runs twice and keeps the calls", async () => {
    const id = randomUUID();
    expect(await save(editor, id)).toBe("ok");
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
    expect(await call(id)).toBeTruthy();
  });

  test("an editor calls by the batch id while the link's switches are off, and is recorded", async () => {
    await as(editor);
    const card = (await q("select public.al_call_open($1, $2, 'Editor Example', $3) as c", [batch, MINE, student]))[0].c;
    expect(card).toMatchObject({ held_by: null, mobile: "94771234567" });
    const id = randomUUID();
    expect(await save(editor, id, "answered")).toBe("ok");
    expect(await call(id)).toMatchObject({ user_id: editor.id, outcome: "answered", campaign_id: batch });
    expect((await board(editor)).calls).toHaveLength(1);
  });

  test("a viewer sees the list but can't open, call, save answers or fix", async () => {
    const id = randomUUID();
    await save(editor, id, "answered");
    const seen = await board(viewer, batch, OTHER);
    expect(seen.calls).toHaveLength(1);
    expect(seen.calls[0].id).toBeNull();
    expect(JSON.stringify(seen)).not.toContain("First words");
    expect(await save(viewer, randomUUID())).toBe("P0001");
    expect(await outcome(db, "select public.al_call_open($1, $2, 'Viewer Example', $3)", [batch, OTHER, student])).toBe("P0001");
    expect(await outcome(db, "select public.al_call_details($1, $2, 'Viewer Example', $3, true, true)", [batch, OTHER, student])).toBe("P0001");
    expect(await fix(viewer, id, "busy")).toBe("42501");
  });

  test.each([["no login", () => anon], ["a member without the page", () => member]])("the batch id gives nothing to %s", async (_, who) => {
    // Whoever holds the link knows the batch id, so it must never work as a key.
    await owner("update public.al_campaigns set progress_contacts = true, progress_calling = true where id = $1", [batch]);
    expect(await board(who())).toBeNull();
    const id = randomUUID();
    expect(await save(who(), id)).toBe("P0001");
    expect(await call(id)).toBeUndefined();
    await save(editor, id, "answered");
    expect(await fix(who(), id, "busy")).toBe("42501");
    expect((await call(id)).outcome).toBe("answered");
  });

  test("the link still needs both switches", async () => {
    expect(await board(anon, token)).toBeNull();
    expect(await save(anon, randomUUID(), null, token)).toBe("P0001");
    await owner("update public.al_campaigns set progress_contacts = true, progress_calling = true where id = $1", [batch]);
    expect(await board(anon, token)).not.toBeNull();
    expect(await save(anon, randomUUID(), null, token)).toBe("ok");
  });

  test("an editor fixes anyone's call at any age, and the caller and time stay", async () => {
    const id = randomUUID();
    await save(editor, id, "answered", batch, OTHER);
    await owner("update public.al_calls set caller = 'Nimal Example', started_at = now() - interval '9 days', finished_at = now() - interval '9 days' where id = $1", [id]);
    const before = await call(id);
    expect(await fix(editor, id, "no_answer", inHours(1), "  Rang out ")).toBe("ok");
    expect(await call(id)).toMatchObject({
      outcome: "no_answer", call_back_at: null, note: "Rang out", caller: "Nimal Example", started_at: before.started_at, finished_at: before.finished_at,
    });
    const log = await owner("select actor_id, summary, details from public.activity_log where action = 'al_call.fixed' and details->>'call_id' = $1", [id]);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actor_id: editor.id, summary: "Fixed an A/L call by Nimal Example", details: { from: "answered", to: "no_answer" } });
    expect(JSON.stringify(log)).not.toContain("Rang out");
  });

  test("a call back time must make sense, but an old one can stay while the note changes", async () => {
    const id = randomUUID();
    await save(editor, id, "answered");
    expect(await fix(editor, id, null)).toBe("P0001");
    expect(await fix(editor, id, "call_back")).toBe("P0001");
    expect(await fix(editor, id, "call_back", inHours(24 * 91))).toBe("P0001");
    expect(await fix(editor, id, "call_back", inHours(3))).toBe("ok");
    const old = inHours(-24 * 5);
    expect(await fix(editor, id, "call_back", old)).toBe("P0001");
    await owner("update public.al_calls set call_back_at = $2 where id = $1", [id, old]);
    expect(await fix(editor, id, "call_back", old, "New words")).toBe("ok");
    expect((await call(id)).note).toBe("New words");
  });

  test("a call taken away leaves the list, and comes back as it was", async () => {
    const id = randomUUID();
    await save(editor, id, "answered");
    expect(await fix(editor, id, null, null, "", true)).toBe("ok");
    expect((await board(editor)).calls).toEqual([]);
    expect(await fix(editor, id, null, null, "", false)).toBe("ok");
    expect(await call(id)).toMatchObject({ outcome: "answered", note: "First words", undone_at: null });
    expect(await fix(editor, randomUUID(), "busy")).toBe("P0001");
  });

  test("a WhatsApp message can be taken away but never given an outcome", async () => {
    const id = randomUUID();
    await as(editor);
    await q("select public.al_call_save($1, $2, 'Editor Example', $3, $4, 'whatsapp')", [batch, MINE, id, student]);
    expect(await fix(editor, id, "answered")).toBe("23514");
    expect(await fix(editor, id, null, null, "", true)).toBe("ok");
  });
});
