// Online answers: a paper's Form sheet brings students onto the exam in the Online hall.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATIONS = [
  "supabase/migrations/20270121000100_online_answers.sql",
  "supabase/migrations/20270122000101_online_matching.sql",
  "supabase/migrations/20270123000102_online_matching_speed.sql",
];
type Person = Actor & { id: string };

let db: pg.Client;
let operator: Person;
let onlineMarker: Person;
let hallMarker: Person;
let viewer: Person;
let online: string;
let sasip: string;
let exam: string;
let mcq: string;
let paper: string;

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
let nextNo = 6001;
const student = async (email?: string, name = "Student Example", no = `99${nextNo++}`) => {
  await asOwner(db);
  const id = (await q("insert into public.mark_students (full_name, student_no, exam_year) values ($2, $1, 2027) returning id", [no, name]))[0].id;
  if (email) await q("insert into public.mark_student_contacts (student_id, email) values ($1, $2)", [id, email]);
  return { id, no };
};
const FILE = (n: number) => `file${String(n).padStart(8, "0")}x`;
type Row = { row: number; no?: string; name?: string; email?: string; file?: string; sent?: string; count?: number; student?: string };
const BRING = "select public.mark_online_bring_in($1, $2::jsonb, $3) as r";
const bring = async (rows: Row[], save = true) => (await q(BRING, [paper, JSON.stringify(rows), save]))[0].r;
const answers = async () => {
  await asOwner(db);
  return q(
    `select s.student_id, s.centre_id, a.file_id, a.sent_count from public.mark_sheets s
     left join public.mark_answers a on a.sheet_id = s.id and a.part_id = $2 where s.exam_id = $1 order by s.student_id`,
    [exam, mcq],
  );
};

beforeAll(async () => {
  db = await session();
  await asOwner(db);
  online = (await q("insert into public.centres (name, sort_order) values ('Online', -1000) returning id"))[0].id;
  sasip = (await q("insert into public.centres (name) values ('Sasip B') returning id"))[0].id;
  operator = await person("Olu Operator", { student_details: "edit", marks: "edit" });
  onlineMarker = await person("Ola Marker", { marks: "edit" }, [online]);
  hallMarker = await person("Hal Marker", { marks: "edit" }, [sasip]);
  viewer = await person("Vic Viewer", { marks: "view" });
});
beforeEach(async () => {
  const batch = await createBatch(db);
  await asOwner(db);
  exam = (await q("insert into public.exams (batch_id, name) values ($1, $2) returning id", [batch, `RFP B${nextNo}`]))[0].id;
  mcq = (await q("insert into public.exam_parts (exam_id, name, max_marks, sort_order) values ($1, 'MCQ', 50, 1) returning id", [exam]))[0].id;
  await q("insert into public.exam_parts (exam_id, name, max_marks, sort_order) values ($1, 'SE & Essay', 50, 2)", [exam]);
  await q("insert into public.mark_exams (exam_id, grades) values ($1, '[{\"grade\":\"A\",\"min\":75},{\"grade\":\"F\",\"min\":0}]')", [exam]);
  paper = (await q("insert into public.papers (title, exam_id, part) values ('RFP B - MCQ', $1, 'mcq') returning id", [exam]))[0].id;
});
afterAll(() => db.end());

test("the migrations run twice", async () => {
  await asOwner(db);
  for (const m of [...MIGRATIONS, ...MIGRATIONS]) await db.query(readFileSync(m, "utf8"));
});

describe("the sheet link", () => {
  const SET = "select public.mark_answer_sheet_set($1, $2)";
  const URL = "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz012345/edit";

  test("an Operator keeps and clears it, and only the marking team reads it", async () => {
    await as(operator);
    await q(SET, [paper, URL]);
    await as(hallMarker);
    expect(await q("select part, url from public.mark_answer_sheets($1)", [exam])).toEqual([{ part: "mcq", url: URL }]);
    await as(operator);
    await q(SET, [paper, ""]);
    await asOwner(db);
    expect(await q("select * from public.mark_answer_sheets where paper_id = $1", [paper])).toEqual([]);
  });

  test("markers cannot set it, and only a Google Sheets link is taken", async () => {
    for (const who of [onlineMarker, viewer, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, SET, [paper, URL])).toBe("42501");
    }
    await as(operator);
    expect(await outcome(db, SET, [paper, "https://example.test/sheet"])).toBe("23514");
  });
});

describe("checking the sheet", () => {
  test("a sure ID adds the student to the Online hall with the answer, and a second run adds nobody", async () => {
    const a = await student("a@example.test");
    await as(onlineMarker);
    const r = await bring([{ row: 2, no: `#${a.no}`, email: "A@example.test", file: FILE(1), sent: "2026-12-13T04:00:00Z" }]);
    expect(r.added).toBe(1);
    expect(r.rows).toEqual([{ row: 2, verdict: "added", count: 1, student: { id: a.id, name: "Student Example", no: a.no } }]);
    expect(await answers()).toEqual([{ student_id: a.id, centre_id: online, file_id: FILE(1), sent_count: 1 }]);
    await as(onlineMarker);
    const again = await bring([{ row: 2, no: a.no, email: "a@example.test", file: FILE(1), sent: "2026-12-13T04:00:00Z" }]);
    expect([again.added, again.rows[0].verdict]).toEqual([0, "same"]);
  });

  test("a student who sent twice keeps the newest file", async () => {
    const a = await student();
    await as(onlineMarker);
    await bring([
      { row: 2, no: a.no, file: FILE(2), sent: "2026-12-13T05:00:00Z" },
      { row: 3, no: a.no, file: FILE(3), sent: "2026-12-13T04:00:00Z" },
    ]);
    expect(await answers()).toEqual([{ student_id: a.id, centre_id: online, file_id: FILE(2), sent_count: 2 }]);
  });

  test("an ID one digit off is sure only when the name agrees", async () => {
    const a = await student(undefined, "Samadhi Sathsari", "970018");
    await student(undefined, "Tharushi Example", "970208");
    await as(onlineMarker);
    const r = await bring([
      { row: 2, no: "97008", name: "samadhi  sathsari", file: FILE(4) },
      { row: 3, no: "97008", name: "Someone Else", file: FILE(5) },
    ]);
    expect(r.rows.map((x: { row: number; student: { id: string } }) => [x.row, x.student.id])).toEqual([[2, a.id]]);
    // Two IDs are a digit away from 97008 and the name is no one's, so there is nothing to suggest.
    expect(r.look).toEqual([{ row: 3, reason: "unknown_id", suggest: null }]);
  });

  test("unknown, missing or someone else's IDs wait for a look, with a suggestion by name", async () => {
    const a = await student("a2@example.test", "Nimal Perera");
    const b = await student("b2@example.test", "Kamala Silva");
    await as(onlineMarker);
    const r = await bring([
      { row: 2, no: a.no, name: "Kamala Silva", email: "a2@example.test", file: FILE(4) },
      { row: 3, no: "123", name: "Kamala Silva", file: FILE(5) },
      { row: 4, name: "Kamala Silva", file: FILE(6) },
      { row: 5, no: a.no, file: "" },
    ]);
    const kamala = { id: b.id, name: "Kamala Silva", no: b.no };
    expect(r.look).toEqual([
      { row: 2, reason: "name_differs", suggest: kamala },
      { row: 3, reason: "unknown_id", suggest: kamala },
      { row: 4, reason: "no_id", suggest: kamala },
      { row: 5, reason: "no_file", suggest: null },
    ]);
    expect(await answers()).toEqual([]);
  });

  test("the Form's email never finds a student, and is kept apart from the LMS email", async () => {
    const a = await student("lms@example.test", "Nimal Perera");
    await as(onlineMarker);
    expect((await bring([{ row: 2, email: "lms@example.test", file: FILE(7) }])).look[0].reason).toBe("no_id");
    await bring([{ row: 2, no: a.no, name: "Nimal", email: " Form@Example.test ", file: FILE(7) }]);
    await as(operator);
    expect(await q("select * from public.mark_form_emails($1, $2)", [exam, [a.id]])).toEqual([
      { student_id: a.id, email: "form@example.test" },
    ]);
    await as(onlineMarker);
    expect(await outcome(db, "select * from public.mark_form_emails($1, $2)", [exam, [a.id]])).toBe("42501");
    expect(await outcome(db, "select form_email from public.mark_answers")).toBe("42501");
  });

  test("a sheet of 60 rows against 400 students stays well inside the time limit", async () => {
    await asOwner(db);
    await q(
      `insert into public.mark_students (full_name, student_no, exam_year)
       select 'Student ' || chr(65 + i % 26) || chr(65 + (i / 26) % 26) || ' Example', (980000 + i)::text, 2027
       from generate_series(1, 400) i`,
    );
    const rows = Array.from({ length: 60 }, (_, i) => ({
      row: i + 2,
      no: i % 10 === 0 ? String(98000 + i) : String(980001 + i),
      name: `Student ${String.fromCharCode(65 + ((i + 1) % 26))}${String.fromCharCode(65 + Math.floor((i + 1) / 26) % 26)} Example`,
      file: FILE(100 + i),
    }));
    await as(onlineMarker);
    const started = Date.now();
    const r = await bring(rows, false);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(r.rows.length + r.look.length).toBe(60);
  });

  test("an Operator's choice is taken, a marker's is not", async () => {
    const a = await student();
    const row = { row: 2, no: "123", file: FILE(8), student: a.id };
    await as(onlineMarker);
    expect((await bring([row])).look).toHaveLength(1);
    await as(operator);
    expect((await bring([row])).added).toBe(1);
  });

  test("a student in a physical hall stays there, with the answer kept", async () => {
    const a = await student();
    await as(operator);
    await q("select public.mark_sheets_add($1, $2, $3)", [exam, [a.id], sasip]);
    await as(onlineMarker);
    const r = await bring([{ row: 2, no: a.no, file: FILE(9) }]);
    expect(r.rows[0].verdict).toBe("other_hall");
    expect(await answers()).toEqual([{ student_id: a.id, centre_id: sasip, file_id: FILE(9), sent_count: 1 }]);
  });

  test("a check without saving changes nothing", async () => {
    const a = await student();
    await as(operator);
    expect((await bring([{ row: 2, no: a.no, file: FILE(10) }], false)).rows[0].verdict).toBe("added");
    expect(await answers()).toEqual([]);
  });

  test("markers of other halls, viewers and visitors are refused", async () => {
    const a = await student();
    await as(hallMarker);
    expect(await message(BRING, [paper, JSON.stringify([{ row: 2, no: a.no, file: FILE(11) }]), true])).toBe(
      "Only markers of the Online hall can check the online sheet.",
    );
    for (const who of [viewer, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, BRING, [paper, "[]", true])).toBe("42501");
    }
    expect(await answers()).toEqual([]);
  });

  test("a locked exam refuses, and a paper with no MCQ part says so", async () => {
    await asOwner(db);
    await q("update public.exam_parts set name = 'Part one' where id = $1", [mcq]);
    await as(operator);
    expect(await message(BRING, [paper, "[]", false])).toMatch(/ has no single MCQ part on the Marks desk\.$/);
    await asOwner(db);
    await q("update public.mark_exams set state = 'locked' where exam_id = $1", [exam]);
    await as(operator);
    expect(await message(BRING, [paper, "[]", false])).toMatch(/ is locked\.$/);
  });
});

describe("progress on the Papers pages", () => {
  test("counts each part for anyone signed in, and refuses a visitor", async () => {
    const [a, b] = [await student(), await student()];
    await as(operator);
    await q("select public.mark_sheets_add($1, $2, $3)", [exam, [a.id, b.id], sasip]);
    await q("select * from public.mark_save($1, $2::jsonb)", [
      exam,
      JSON.stringify([{ student_id: a.id, part_id: mcq, status: "marked", marks: 40, version: 0, centre_id: sasip }]),
    ]);
    await as({ kind: "user", id: await createPerson(db, { name: "Pat Papers", pageAccess: {} as never }), aal: "aal2" });
    const rows = await q("select part_kind, total, done, state from public.mark_paper_progress($1) order by part_kind", [[exam]]);
    expect(rows).toEqual([
      { part_kind: "essay", total: 2, done: 0, state: "open" },
      { part_kind: "mcq", total: 2, done: 1, state: "open" },
    ]);
    await as({ kind: "anon" } as Actor);
    expect(await outcome(db, "select * from public.mark_paper_progress($1)", [[exam]])).toBe("42501");
  });
});
