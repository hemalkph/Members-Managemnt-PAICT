// Halls for markers: who gives them, what a marker can do with them, and the Marks desk without the two-step code.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270119000098_marker_halls.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let main: Person;
let operator: Person;
let anna: Person;
let online: string;
let sasip: string;
let vidula: string;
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
const person = async (name: string, opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, { name, ...opts }),
  aal: "aal2",
});
const SET = "select public.mark_halls_set($1, $2) as n";
const give = async (who: Person, ...halls: string[]) => {
  await as(main);
  return (await q(SET, [who.id, halls]))[0].n as number;
};
const operatorsAdd = async (on: boolean) => {
  await as(main);
  await q("select public.mark_operators_add_set($1)", [on]);
};
const pageOf = async (who: Person) => {
  await asOwner(db);
  return (await q("select page_access from public.profiles where id = $1", [who.id]))[0].page_access;
};
const hasPage = async (who: Actor, page: string) => {
  await as(who);
  return (await q("select public.has_page($1) as ok", [page]))[0].ok as boolean;
};
const SAVE = "select * from public.mark_save($1, $2::jsonb)";
const save = async (student: string, centre: string | null = null, marks = 20) =>
  (await q(SAVE, [exam, JSON.stringify([{ student_id: student, part_id: mcq, status: "marked", marks, version: 0, centre_id: centre }])]))[0];
const hallOf = async (student: string) => {
  await asOwner(db);
  return (await q("select centre_id from public.mark_sheets where exam_id = $1 and student_id = $2", [exam, student]))[0]?.centre_id;
};
let nextNo = 7001;
async function student(centre: string | null = null, on = true): Promise<string> {
  await asOwner(db);
  const [{ id }] = await q(
    "insert into public.mark_students (full_name, student_no, exam_year) values ('Student Example', $1, 2027) returning id",
    [`98${nextNo++}`],
  );
  if (on) await q("insert into public.mark_sheets (exam_id, student_id, centre_id) values ($1, $2, $3)", [exam, id, centre]);
  return id;
}

// The rerun below swaps in an older has_page; the newest goes back once this file is done.
let newestHasPage = "";

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  newestHasPage = (await db.query("select pg_get_functiondef('public.has_page(text, boolean)'::regprocedure) as d"))
    .rows[0].d;
  main = await person("Mia Main", { mainAdmin: true });
  operator = await person("Olu Operator", { pageAccess: { student_details: "edit", marks: "edit" } });
  await asOwner(db);
  [online, sasip, vidula] = (
    await q("insert into public.centres (name) values ('Online H'), ('Sasip H'), ('Vidula H') returning id")
  ).map((r) => r.id);
});
beforeEach(async () => {
  await operatorsAdd(false);
  const batch = await createBatch(db);
  await asOwner(db);
  exam = (await q("insert into public.exams (batch_id, name) values ($1, $2) returning id", [batch, `RFP H${nextNo}`]))[0].id;
  mcq = (await q("insert into public.exam_parts (exam_id, name, max_marks, sort_order) values ($1, 'MCQ', 50, 1) returning id", [exam]))[0].id;
  await q("insert into public.mark_exams (exam_id, grades) values ($1, '[{\"grade\":\"A\",\"min\":75},{\"grade\":\"F\",\"min\":0}]')", [exam]);
  anna = await person("Anna Marker", { pageAccess: { marks: "edit" } });
  await give(anna, sasip, online);
});
afterAll(async () => {
  await asOwner(db);
  await db.query(newestHasPage);
  await db.end();
});

test("the migration runs twice", async () => {
  await asOwner(db);
  // This older migration redefines has_page; put the newest one back for the other test files.
  const current = (await db.query("select pg_get_functiondef('public.has_page(text, boolean)'::regprocedure) as d")).rows[0].d;
  try {
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  } finally {
    await db.query(current);
  }
});

describe("giving halls", () => {
  test("only an Operator gives halls, and only a main admin turns on adding markers", async () => {
    const ben = await person("Ben Marker", { pageAccess: { marks: "edit" } });
    for (const who of [anna, ben]) {
      await as(who);
      expect(await outcome(db, SET, [ben.id, [online]])).toBe("42501");
      expect(await outcome(db, "select public.mark_halls_view()")).toBe("42501");
    }
    await as(operator);
    expect(await outcome(db, SET, [ben.id, [online]])).toBe("ok");
    expect(await outcome(db, "select public.mark_operators_add_set(true)")).toBe("42501");
    await as({ kind: "anon" });
    for (const sql of ["select public.mark_halls_view()", "select * from public.mark_marker_halls()", "select * from public.mark_member_halls"])
      expect(await outcome(db, sql), sql).toBe("42501");
    await as(main);
    expect(await outcome(db, "insert into public.mark_member_halls default values")).toBe("42501");
  });

  test("with the setting off, an Operator gives halls only to members who have the Marks desk", async () => {
    const otto = await person("Otto Other");
    await as(operator);
    expect(await message(SET, [otto.id, [online]])).toBe(
      "Otto Other cannot enter marks yet. A main admin gives them the Marks desk in Members.",
    );
    const names = (await q("select public.mark_halls_view() as v"))[0].v.people.map((p: { id: string }) => p.id);
    expect(names).toContain(anna.id);
    expect(names).not.toContain(otto.id);
    await q(SET, [anna.id, []]);
    expect(await pageOf(anna)).toEqual({ marks: "edit" });
  });

  test("with it on, a hall opens the Marks desk for any member and taking the last one closes it", async () => {
    const otto = await person("Otto Other", { pageAccess: { papers: "view" } });
    await operatorsAdd(true);
    await as(operator);
    expect((await q("select public.mark_halls_view() as v"))[0].v.people.map((p: { id: string }) => p.id)).toContain(otto.id);
    await q(SET, [otto.id, [online, vidula]]);
    expect(await pageOf(otto)).toEqual({ papers: "view", marks: "edit" });
    expect([await hasPage(otto, "marks"), await hasPage(otto, "student_details")]).toEqual([true, false]);
    await as(operator);
    await q(SET, [otto.id, []]);
    expect(await pageOf(otto)).toEqual({ papers: "view" });
  });

  test("an Operator can never change another page, or a read only marker", async () => {
    await operatorsAdd(true);
    const vera = await person("Vera Viewer", { pageAccess: { marks: "view" } });
    await as(operator);
    expect(await message(SET, [vera.id, [online]])).toContain("A main admin gives them the Marks desk in Members.");
    expect(await outcome(db, "update public.profiles set page_access = '{\"marks\":\"edit\"}' where id = $1", [operator.id])).toBe("42501");
    expect(await message(SET, [main.id, [online]])).toBe("Mia Main is an Operator and marks every hall.");
    expect(await message(SET, [anna.id, [exam]])).toBe("Choose a hall from the list.");
    await give(vera, online);
    expect(await pageOf(vera)).toEqual({ marks: "edit" });
  });

  test("it says how many waiting papers are left in a hall that was taken away", async () => {
    const s = await student(sasip);
    await as(operator);
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [s], anna.id]);
    expect(await give(anna, sasip)).toBe(0);
    expect(await give(anna, online)).toBe(1);
  });
});

describe("marking with halls", () => {
  test("a marker marks their own halls and a student with no hall, who takes the hall on the desk", async () => {
    const [own, none, other, fresh] = [await student(sasip), await student(), await student(vidula), await student(null, false)];
    await as(anna);
    expect((await save(own)).result).toBe("saved");
    expect((await save(none, online)).result).toBe("saved");
    expect(await save(other, sasip)).toMatchObject({ result: "refused", reason: "This student is in Vidula H, which is not one of your halls" });
    expect(await save(fresh, vidula)).toMatchObject({ result: "refused", reason: "This student is in Vidula H, which is not one of your halls" });
    expect([await hallOf(none), await hallOf(other), await hallOf(fresh)]).toEqual([online, vidula, undefined]);
    await as(operator);
    expect((await save(other)).result).toBe("saved");
  });

  test("a marker cannot move a student into or out of another hall", async () => {
    const [none, other] = [await student(), await student(vidula)];
    const MOVE = "select public.mark_sheet_set($1, $2::jsonb)";
    const move = (s: string, centre_id: string | null) => message(MOVE, [exam, JSON.stringify([{ student_id: s, centre_id }])]);
    await as(anna);
    expect(await move(other, sasip)).toBe("This student is in Vidula H, which is not one of your halls.");
    expect(await move(none, vidula)).toBe("Choose one of your own halls.");
    expect(await move(none, sasip)).toBe("ok");
    expect(await move(none, null)).toBe("Choose one of your own halls.");
    expect(await move(none, online)).toBe("ok");
    expect(await message("select public.mark_student_add($1, 'A Example', null, $2)", [exam, vidula])).toBe("Choose one of your own halls.");
    await as(operator);
    expect(await move(other, sasip)).toBe("ok");
  });

  test("someone with no hall reads and cannot enter marks", async () => {
    const s = await student();
    await give(anna);
    await asOwner(db);
    await q("update public.profiles set page_access = '{\"marks\":\"edit\"}' where id = $1", [anna.id]);
    await as(anna);
    expect(await hasPage(anna, "marks")).toBe(true);
    expect(await outcome(db, SAVE, [exam, "[]"])).toBe("42501");
    await as(operator);
    expect(await message("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [s], anna.id])).toBe(
      "Anna Marker cannot enter marks. Give them a hall first.",
    );
  });

  test("papers are given and shared only to people of that hall", async () => {
    const [a, b] = [await student(vidula), await student()];
    await as(operator);
    expect(await message("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [a, b], anna.id])).toBe("Anna Marker does not mark in Vidula H.");
    expect(await message("select * from public.mark_share($1, $2, $3, $4)", [exam, [mcq], [anna.id], vidula])).toBe(
      "Anna Marker does not mark in Vidula H.",
    );
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [b], anna.id]);
    expect(await message("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [a], operator.id])).toBe("ok");
  });

  test("the halls of markers are read by the desk, and an Operator is not in that list", async () => {
    await as(operator);
    const rows = await q("select * from public.mark_marker_halls()");
    expect(new Set(rows.find((r) => r.user_id === anna.id).halls)).toEqual(new Set([online, sasip]));
    expect(rows.some((r) => r.user_id === operator.id)).toBe(false);
  });
});

describe("the two-step code", () => {
  test("a marker works without it, and reads what the desk shows", async () => {
    const s = await student(sasip);
    const low = { ...anna, aal: "aal1" } as Person;
    await as(low);
    expect((await save(s)).result).toBe("saved");
    for (const [sql, id] of [
      ["select 1 from public.exams where id = $1", exam],
      ["select 1 from public.exam_parts where exam_id = $1", exam],
      ["select 1 from public.centres where id = $1", sasip],
      ["select 1 from public.mark_students where id = $1", s],
    ])
      expect(await q(sql, [id]), sql).toHaveLength(1);
    expect((await q("select public.mark_changes($1, null) as c", [exam]))[0].c.sheets).toHaveLength(1);
    expect(await hasPage(low, "student_details")).toBe(false);
    expect(await hasPage(low, "papers")).toBe(false);
  });

  test("an Operator, an admin and a marker who turned it on still need the code", async () => {
    await asOwner(db);
    await q("insert into auth.mfa_factors (user_id) values ($1)", [anna.id]);
    const reader = await person("Rae Reader", { pageAccess: { marks: "edit", student_details: "view" } });
    for (const who of [anna, operator, main, reader]) {
      expect(await hasPage({ ...who, aal: "aal1" } as Actor, "marks")).toBe(false);
      expect(await hasPage(who, "marks")).toBe(true);
    }
  });
});
