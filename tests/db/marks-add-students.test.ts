// Students join an exam when their paper arrives: who adds them, where, and who takes them off.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270120000099_marks_add_students.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let operator: Person;
let anna: Person;
let ben: Person;
let noHall: Person;
let viewer: Person;
let online: string;
let sasip: string;
let exam: string;
let mcq: string;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const message = async (sql: string, params: unknown[] = []) => {
  try {
    await db.query(sql, params);
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
};
const as = (who: Actor) => actAs(db, who);
const person = async (name: string, page_access: object, halls: string[] = []): Promise<Person> => {
  const id = await createPerson(db, { name, pageAccess: page_access as never });
  await asOwner(db);
  for (const h of halls) await q("insert into public.mark_member_halls (user_id, centre_id) values ($1, $2)", [id, h]);
  return { kind: "user", id, aal: "aal2" };
};
let nextNo = 8001;
const students = async (n: number): Promise<string[]> => {
  await asOwner(db);
  const out: string[] = [];
  for (let i = 0; i < n; i++)
    out.push(
      (await q("insert into public.mark_students (full_name, student_no, exam_year) values ('Student Example', $1, 2027) returning id", [`97${nextNo++}`]))[0].id,
    );
  return out;
};
const ADD = "select public.mark_sheets_add($1, $2, $3) as n";
const OFF = "select public.mark_sheets_take_off($1, $2) as n";
const add = async (ids: string[], hall: string | null) => (await q(ADD, [exam, ids, hall]))[0].n;
const sheets = async () => {
  await asOwner(db);
  return q("select student_id, centre_id, added_by from public.mark_sheets where exam_id = $1", [exam]);
};
const save = async (student: string, status: string, marks: number | null) =>
  (
    await q("select * from public.mark_save($1, $2::jsonb)", [
      exam,
      JSON.stringify([{ student_id: student, part_id: mcq, status, marks, version: 0, centre_id: sasip }]),
    ])
  )[0].result;

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  [online, sasip] = (await q("insert into public.centres (name) values ('Online A'), ('Sasip A') returning id")).map((r) => r.id);
  operator = await person("Olu Operator", { student_details: "edit", marks: "edit" });
  anna = await person("Anna Marker", { marks: "edit" }, [sasip]);
  ben = await person("Ben Marker", { marks: "edit" }, [online]);
  noHall = await person("Vera Marker", { marks: "edit" });
  viewer = await person("Vic Viewer", { marks: "view" });
});
beforeEach(async () => {
  const batch = await createBatch(db);
  await asOwner(db);
  exam = (await q("insert into public.exams (batch_id, name) values ($1, $2) returning id", [batch, `RFP A${nextNo}`]))[0].id;
  mcq = (await q("insert into public.exam_parts (exam_id, name, max_marks, sort_order) values ($1, 'MCQ', 50, 1) returning id", [exam]))[0].id;
  await q("insert into public.mark_exams (exam_id, grades) values ($1, '[{\"grade\":\"A\",\"min\":75},{\"grade\":\"F\",\"min\":0}]')", [exam]);
});
afterAll(() => db.end());

test("the migration runs twice", async () => {
  await asOwner(db);
  await db.query(readFileSync(MIGRATION, "utf8"));
  await db.query(readFileSync(MIGRATION, "utf8"));
});

describe("adding", () => {
  test("a marker adds saved students into their own hall, each once", async () => {
    const [a, b] = await students(2);
    await as(anna);
    expect(await add([a, b], sasip)).toBe(2);
    expect(await add([a, b], sasip)).toBe(0);
    expect((await sheets()).sort((x, y) => (x.student_id < y.student_id ? -1 : 1))).toEqual(
      [a, b].sort().map((student_id) => ({ student_id, centre_id: sasip, added_by: anna.id })),
    );
  });

  test("a marker cannot use another hall or none, and adds up to 200", async () => {
    const [a] = await students(1);
    await as(anna);
    expect(await message(ADD, [exam, [a], online])).toBe("Choose one of your own halls.");
    expect(await message(ADD, [exam, [a], null])).toBe("Choose one of your own halls.");
    expect(await message(ADD, [exam, Array(201).fill(a), sasip])).toBe("Add up to 200 students at a time.");
    await as(operator);
    expect(await add([a], null)).toBe(1);
  });

  test("a marker with no hall, a viewer and a visitor cannot add", async () => {
    const [a] = await students(1);
    for (const who of [noHall, viewer, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, ADD, [exam, [a], sasip])).toBe("42501");
    }
    expect(await sheets()).toEqual([]);
  });

  test("two markers with the same student make one row, in the first hall", async () => {
    const [a] = await students(1);
    await as(anna);
    await add([a], sasip);
    await as(ben);
    expect(await add([a], online)).toBe(0);
    expect(await sheets()).toEqual([{ student_id: a, centre_id: sasip, added_by: anna.id }]);
  });
});

describe("taking off", () => {
  test("students with a mark or Did not write stay, and everyone stays in the saved list", async () => {
    const [marked, missing, given, empty] = await students(4);
    await as(operator);
    await add([marked, missing, given, empty], sasip);
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [given], anna.id]);
    expect(await save(marked, "marked", 0)).toBe("saved");
    expect(await save(missing, "missing", null)).toBe("saved");
    expect((await q(OFF, [exam, [marked, missing, given, empty]]))[0].n).toBe(2);
    expect((await sheets()).map((s) => s.student_id).sort()).toEqual([marked, missing].sort());
    const log = await q("select summary from public.activity_log where action = 'marks.taken_off' and entity_id = $1", [exam]);
    expect(log).toEqual([{ summary: expect.stringMatching(/^Took 2 students with no marks off RFP A/) }]);
    const saved = () => q("select id from public.mark_students where id = any ($1)", [[marked, missing, given, empty]]);
    expect(await saved()).toHaveLength(4);
  });

  test("a marker who still had the student open can save, and the student comes back", async () => {
    const [a] = await students(1);
    await as(operator);
    await add([a], null);
    await q(OFF, [exam, [a]]);
    await as(anna);
    expect(await save(a, "marked", 31)).toBe("saved");
    expect(await sheets()).toEqual([{ student_id: a, centre_id: sasip, added_by: anna.id }]);
  });

  test("removing the exam keeps the saved students", async () => {
    const ids = await students(2);
    await as(operator);
    await add(ids, sasip);
    await q("select public.mark_exam_remove($1)", [exam]);
    await asOwner(db);
    expect(await q("select id from public.mark_students where id = any ($1)", [ids])).toHaveLength(2);
  });

  test("only an Operator can, and not on a locked exam", async () => {
    const [a] = await students(1);
    await as(operator);
    await add([a], sasip);
    for (const who of [anna, viewer, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, OFF, [exam, [a]])).toBe("42501");
    }
    await asOwner(db);
    await q("update public.mark_exams set state = 'locked' where exam_id = $1", [exam]);
    await as(operator);
    expect(await message(OFF, [exam, [a]])).toMatch(/ is locked\.$/);
    await as(anna);
    expect(await message(ADD, [exam, [a], sasip])).toMatch(/ is locked\.$/);
    expect(await sheets()).toHaveLength(1);
  });
});
