// A/L Results calling list: whoever holds the progress link can call students while an editor
// has both switches on. Each browser changes only its own calls, a repeat send counts once,
// and two people never hold the same student.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

// 123 replaces two functions of 122, so running 122 again must be followed by 123.
const MIGRATIONS = ["20270212000122_al_calls.sql", "20270213000123_al_calls_team.sql"];
type Person = Actor & { id: string };

let db: pg.Client;
let editor: Person;
let viewer: Person;
let member: Person;
let batch = "";
let token = "";
let students: string[] = [];
let outsider = "";
const anon: Actor = { kind: "anon" };
const NIMAL = randomUUID();
const KASUN = randomUUID();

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
const board = async (device = NIMAL, link: string | null = token) => {
  await as(anon);
  return (await q("select public.al_calls_board($1::uuid, $2::uuid) as b", [link, device]))[0].b;
};
const open = async (student: string, device = NIMAL, name = "Nimal Example") => {
  await as(anon);
  return (await q("select public.al_call_open($1, $2, $3, $4) as c", [token, device, name, student]))[0].c;
};
type Save = { id: string; student?: string; device?: string; name?: string; kind?: string; age?: number; outcome?: string | null; back?: string | null; note?: string; undone?: boolean; link?: string };
const SAVE = "select public.al_call_save($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)";
const save = async (s: Save) => {
  await as(anon);
  return outcome(db, SAVE, [
    s.link ?? token, s.device ?? NIMAL, s.name ?? "Nimal Example", s.id, s.student ?? students[0], s.kind ?? "call",
    s.age ?? 0, s.outcome ?? null, s.back ?? null, s.note ?? "", s.undone ?? false,
  ]);
};
const call = async (id: string) => (await owner("select * from public.al_calls where id = $1", [id]))[0];
const switches = (contacts: boolean, calling: boolean) =>
  owner("update public.al_campaigns set progress_contacts = $2, progress_calling = $3 where id = $1", [batch, contacts, calling]);

beforeAll(async () => {
  db = await session();
  editor = await person({ pageAccess: { al_results: "edit" }, name: "Editor Example" });
  viewer = await person({ pageAccess: { al_results: "view" }, name: "Viewer Example" });
  member = await person({ name: "Member Example" });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2040, 'Calls 2040') returning id"))[0].id;
  const other = (await q("insert into public.al_campaigns (exam_year, title) values (2020, 'Other calls 2020') returning id"))[0].id;
  const add = async (campaign: string, key: number) =>
    (
      await q(
        `insert into public.al_students (campaign_id, student_key, full_name, mobile, mobile_norm, whatsapp, whatsapp_norm, check_status, z_score)
         values ($1, $2, 'Student Example', '0771234567', '94771234567', '0711234567', '94711234567', 'found', 1.5) returning id`,
        [campaign, `nic:${key}`],
      )
    )[0].id as string;
  students = [await add(batch, 990001), await add(batch, 990002)];
  outsider = await add(other, 990003);
  await as(editor);
  token = (await q("select public.al_progress_link_set($1, true) as t", [batch]))[0].t;
});
beforeEach(async () => {
  await owner("delete from public.al_calls where campaign_id = $1", [batch]);
  await owner("delete from public.al_call_cards where campaign_id = $1", [batch]);
  await switches(true, true);
});
afterAll(async () => {
  await db.end();
});

describe("A/L Results calling list", () => {
  test("the migration runs twice and keeps the calls", async () => {
    const id = randomUUID();
    expect(await save({ id })).toBe("ok");
    await asOwner(db);
    for (const file of [...MIGRATIONS, ...MIGRATIONS]) await db.query(readFileSync(`supabase/migrations/${file}`, "utf8"));
    expect(await call(id)).toBeTruthy();
  });

  test("only an editor turns calling on, and it is logged", async () => {
    await switches(true, false);
    const set = "select public.al_progress_calling_set($1, true)";
    for (const who of [anon, member, viewer]) {
      await as(who);
      expect(await outcome(db, set, [batch])).toBe("42501");
    }
    await as(editor);
    expect(await outcome(db, set, [batch])).toBe("ok");
    expect(await board()).not.toBeNull();
    const log = await owner("select action from public.activity_log where entity_id = $1", [batch]);
    expect(log.map((r) => r.action)).toContain("al_campaign.progress_calling");
  });

  test.each([
    ["contact numbers off", false, true],
    ["calling off", true, false],
  ])("%s: nothing is read or written", async (_, contacts, calling) => {
    await switches(contacts, calling);
    expect(await board()).toBeNull();
    await expect(open(students[0])).rejects.toMatchObject({ code: "P0001" });
    const id = randomUUID();
    expect(await save({ id })).toBe("P0001");
    expect(await call(id)).toBeUndefined();
    await as(anon);
    expect(await outcome(db, "select public.al_call_details($1, $2, 'Nimal Example', $3, true, true)", [token, NIMAL, students[0]])).toBe("P0001");
  });

  test("an old link or another batch's student does nothing", async () => {
    expect(await board(NIMAL, randomUUID())).toBeNull();
    expect(await board(NIMAL, null)).toBeNull();
    expect(await save({ id: randomUUID(), link: randomUUID() })).toBe("P0001");
    expect(await save({ id: randomUUID(), student: outsider })).toBe("P0001");
    await expect(open(outsider)).rejects.toMatchObject({ code: "P0001" });
  });

  test("the board carries no numbers, notes or other people's call ids", async () => {
    const id = randomUUID();
    await open(students[0]);
    await save({ id, outcome: "answered", note: "Private words" });
    const mine = await board(NIMAL);
    const theirs = await board(KASUN);
    expect(mine.calls).toHaveLength(1);
    expect(mine.calls[0]).toMatchObject({ id, student: students[0], outcome: "answered", caller: "Nimal Example" });
    expect(theirs.calls[0].id).toBeNull();
    const text = JSON.stringify(theirs);
    for (const secret of ["771234567", "711234567", "Private words", NIMAL]) expect(text).not.toContain(secret);
  });

  test("opening a student gives their numbers and history", async () => {
    await save({ id: randomUUID(), outcome: "no_answer", note: "Rang out" });
    const c = await open(students[0], KASUN, "Kasun Example");
    expect(c).toMatchObject({ held_by: null, mobile: "94771234567", whatsapp: "94711234567", publish_ok: null, photo_received: false });
    expect(c.history).toHaveLength(1);
    expect(c.history[0]).toMatchObject({ id: null, outcome: "no_answer", note: "Rang out", caller: "Nimal Example" });
  });

  test("two people never hold the same student, until 10 minutes pass or the first lets go", async () => {
    expect((await open(students[0])).held_by).toBeNull();
    expect((await open(students[0], KASUN, "Kasun Example")).held_by).toBe("Nimal Example");
    expect((await board(KASUN)).holds).toEqual([{ student: students[0], by: "Nimal Example" }]);
    expect((await board(NIMAL)).holds).toEqual([]);

    await owner("update public.al_call_cards set held_until = now() - interval '1 second' where student_id = $1", [students[0]]);
    expect((await open(students[0], KASUN, "Kasun Example")).held_by).toBeNull();

    await as(anon);
    await q("select public.al_call_release($1, $2, $3)", [token, NIMAL, students[0]]);
    expect((await board(NIMAL)).holds).toHaveLength(1); // not Nimal's to let go
    await as(anon);
    await q("select public.al_call_release($1, $2, $3)", [token, KASUN, students[0]]);
    expect((await board(NIMAL)).holds).toEqual([]);
  });

  test("opening the next student lets go of the last one", async () => {
    await open(students[0]);
    await open(students[1]);
    expect((await board(KASUN)).holds).toEqual([{ student: students[1], by: "Nimal Example" }]);
  });

  test("two people opening at the same moment: one of them holds the student", async () => {
    const other = await session();
    try {
      await as(anon);
      await actAs(other, anon);
      const sql = "select public.al_call_open($1, $2, $3, $4) as c";
      const [a, b] = await Promise.all([
        db.query(sql, [token, NIMAL, "Nimal Example", students[0]]),
        other.query(sql, [token, KASUN, "Kasun Example", students[0]]),
      ]);
      expect([a.rows[0].c.held_by, b.rows[0].c.held_by].filter((x) => x === null)).toHaveLength(1);
    } finally {
      await other.end();
    }
  });

  test("the same call sent again counts once and keeps the time of the tap", async () => {
    const id = randomUUID();
    expect(await save({ id, age: 3600 })).toBe("ok");
    expect(await save({ id, age: 3700 })).toBe("ok");
    expect(await save({ id, age: 3700, outcome: "no_answer" })).toBe("ok");
    const b = await board();
    expect(b.calls).toHaveLength(1);
    const minutes = (Date.parse(b.now) - Date.parse(b.calls[0].started_at)) / 60_000;
    expect(minutes).toBeGreaterThan(59);
    expect(minutes).toBeLessThan(61);
  });

  test("a call taken back does not count, even when it arrives twice or first", async () => {
    const id = randomUUID();
    await save({ id });
    expect(await save({ id, undone: true })).toBe("ok");
    expect(await save({ id, undone: true })).toBe("ok");
    expect(await save({ id, outcome: "answered" })).toBe("ok");
    expect((await board()).calls).toEqual([]);
    expect(await call(id)).toBeTruthy(); // kept, marked as taken back
    expect(await save({ id: randomUUID(), undone: true })).toBe("ok");
    expect((await board()).calls).toEqual([]);
  });

  test("only the browser that made the call can change it", async () => {
    const id = randomUUID();
    await save({ id });
    expect(await save({ id, device: KASUN, outcome: "answered" })).toBe("P0001");
    expect(await save({ id, device: KASUN, undone: true })).toBe("P0001");
    expect(await save({ id, student: students[1], outcome: "answered" })).toBe("P0001");
    expect((await call(id)).outcome).toBeNull();
  });

  test("an outcome can be changed for 2 hours, a missing one can be added any time", async () => {
    const id = randomUUID();
    await save({ id });
    await owner("update public.al_calls set started_at = now() - interval '5 hours', saved_at = now() - interval '5 hours' where id = $1", [id]);
    expect(await save({ id, outcome: "no_answer" })).toBe("ok");
    expect(await save({ id, outcome: "answered" })).toBe("ok");
    await owner("update public.al_calls set finished_at = now() - interval '121 minutes' where id = $1", [id]);
    expect(await save({ id, outcome: "answered" })).toBe("ok"); // a late repeat
    expect(await save({ id, outcome: "busy" })).toBe("P0001");
    expect(await save({ id, undone: true })).toBe("P0001");
    expect((await call(id)).outcome).toBe("answered");
  });

  test("a call back needs a sensible time, and changing the outcome clears it", async () => {
    const id = randomUUID();
    const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    expect(await save({ id, outcome: "call_back" })).toBe("P0001");
    expect(await save({ id, outcome: "call_back", back: inHours(24 * 91) })).toBe("P0001");
    expect(await save({ id, outcome: "call_back", back: inHours(2) })).toBe("ok");
    expect((await call(id)).call_back_at).not.toBeNull();
    expect(await save({ id, outcome: "answered", back: inHours(2) })).toBe("ok");
    expect((await call(id)).call_back_at).toBeNull();
  });

  test("a WhatsApp message is saved without an outcome", async () => {
    const id = randomUUID();
    expect(await save({ id, kind: "whatsapp" })).toBe("ok");
    expect((await call(id)).finished_at).not.toBeNull();
    expect(await save({ id: randomUUID(), kind: "whatsapp", outcome: "answered" })).toBe("23514");
    expect(await save({ id: randomUUID(), kind: "email" })).toBe("23514");
  });

  test("a name is needed, and a signed-in caller is recorded", async () => {
    expect(await save({ id: randomUUID(), name: " " })).toBe("P0001");
    const id = randomUUID();
    await as(member);
    expect(await outcome(db, SAVE, [token, NIMAL, "Member Example", id, students[0], "call", 0, null, null, "", false])).toBe("ok");
    expect((await call(id)).user_id).toBe(member.id);
  });

  test("what the student agreed to is kept with who asked", async () => {
    await open(students[0]);
    await as(anon);
    expect(await outcome(db, "select public.al_call_details($1, $2, 'Nimal Example', $3, false, true)", [token, NIMAL, students[0]])).toBe("ok");
    expect(await open(students[0])).toMatchObject({ publish_ok: false, photo_received: true });
    expect((await owner("select details_by from public.al_call_cards where student_id = $1", [students[0]]))[0].details_by).toBe("Nimal Example");
  });

  test("the link can't be used to flood the table", async () => {
    await owner(
      `insert into public.al_calls (id, campaign_id, student_id, caller, device, kind)
       select gen_random_uuid(), $1, $2, 'Nimal Example', $3, 'call' from generate_series(1, 300)`,
      [batch, students[0], NIMAL],
    );
    expect(await save({ id: randomUUID() })).toBe("P0001");
  });

  test("the tables: A/L people read, nobody else, and nobody writes directly", async () => {
    await save({ id: randomUUID() });
    await as(viewer);
    expect(await q("select id from public.al_calls where campaign_id = $1", [batch])).toHaveLength(1);
    await as(member);
    expect(await q("select id from public.al_calls where campaign_id = $1", [batch])).toHaveLength(0);
    await as(anon);
    expect(await outcome(db, "select id from public.al_calls")).toBe("42501");
    for (const who of [anon, editor]) {
      await as(who);
      expect(await outcome(db, "delete from public.al_calls")).toBe("42501");
      expect(await outcome(db, "update public.al_call_cards set held_by = 'Someone'")).toBe("42501");
      expect(await outcome(db, "select public.al_call_campaign($1)", [token])).toBe("42501");
    }
  });

  test("calls never change the student's result", async () => {
    const read = () => owner("select to_jsonb(s) as s from public.al_students s where id = $1", [students[0]]);
    const before = await read();
    await open(students[0]);
    await save({ id: randomUUID(), outcome: "no_answer" });
    expect(await read()).toEqual(before);
  });
});
