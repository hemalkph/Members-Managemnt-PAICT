// Student details: Operators upload the LMS list, markers only look students up.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let operator: Actor;
let marker: Actor;
let viewer: Actor;
/** Opens Student details, but may not change it. */
let reader: Actor;
let outsider: Actor;

type Row = {
  row_no: number;
  name: string;
  email: string;
  student_no?: string;
  exam_year: number;
  district?: string;
  papers_written?: number;
  /** The changes the Operator read before saving. */
  seen?: Record<string, unknown>;
};
type Outcome = { row_no: number; outcome: string; student_id: string | null; changes: Record<string, unknown> };

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const IMPORT = "select * from public.mark_students_import($1::jsonb, $2)";
const load = (rows: Row[], save = true): Promise<Outcome[]> => q(IMPORT, [JSON.stringify(rows), save]);
const row = (n: number, over: Partial<Row> = {}): Row => ({
  row_no: n,
  name: `Student Example ${"abcdefghijklmnopqrstuvwxyz"[n % 26]}`,
  email: `s${n}@example.test`,
  student_no: `99${String(n).padStart(4, "0")}`,
  exam_year: 2027,
  district: "Galle",
  papers_written: 1,
  ...over,
});
/** A student with no email yet, as a marker adds one at a hall. */
const walkIn = async (name: string, no: string | null): Promise<string> => {
  await asOwner(db);
  const [r] = await q(
    "insert into public.mark_students (full_name, student_no, exam_year, to_check) values ($1, $2, 2027, true) returning id",
    [name, no],
  );
  return r.id;
};
const student = async (id: string) => {
  await asOwner(db);
  return (
    await q(
      `select s.student_no, s.full_name, s.name_key, s.exam_year, s.district, s.papers_written, s.to_check, c.email
       from public.mark_students s left join public.mark_student_contacts c on c.student_id = s.id where s.id = $1`,
      [id],
    )
  )[0];
};
/** Save by hand as someone who has just opened the student. */
const save = async (id: string | null, no: string, name: string, email: string, year: number, district: string) =>
  (
    await q(
      `select public.mark_student_save($1, $2, $3, $4, $5, $6, null,
         (select updated_at from public.mark_students where id = $1)) as id`,
      [id, no, name, email, year, district],
    )
  )[0].id as string;
const count = async () => {
  await asOwner(db);
  return (await q("select count(*)::int as n from public.mark_students"))[0].n;
};

beforeAll(async () => {
  db = await session();
  const person = async (pageAccess: Record<string, "edit" | "view">): Promise<Actor> => ({
    kind: "user",
    id: await createPerson(db, { pageAccess }),
    aal: "aal2",
  });
  operator = await person({ student_details: "edit" });
  marker = await person({ marks: "edit" });
  viewer = await person({ marks: "view" });
  reader = await person({ student_details: "view" });
  outsider = await person({});
});

afterAll(() => db.end());

describe("who can do what", () => {
  test("only an Operator can import, save and merge", async () => {
    for (const who of [marker, viewer, reader, outsider]) {
      await actAs(db, who);
      expect(await outcome(db, IMPORT, [JSON.stringify([row(1)]), false])).toBe("42501");
      expect(await outcome(db, "select public.mark_student_save(null, '', 'A Example', '', 2027, '')")).toBe("42501");
      expect(
        await outcome(db, "select public.mark_student_merge(gen_random_uuid(), gen_random_uuid())"),
      ).toBe("42501");
    }
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.mark_students_search('a', 2027)")).toBe("42501");
    expect(await outcome(db, "select * from public.mark_students_summary()")).toBe("42501");
  });

  test("markers look students up but never see an email, and an Operator needs the login code", async () => {
    await actAs(db, operator);
    await load([row(1)]);
    for (const who of [reader, marker]) {
      await actAs(db, who);
      expect((await q("select id, centre_id from public.mark_students")).length).toBeGreaterThan(0);
      expect(await q("select * from public.mark_student_contacts")).toEqual([]);
    }
    expect((await q("select * from public.mark_students_search('990001', 2027)"))[0].student_no).toBe("990001");
    await actAs(db, outsider);
    expect(await q("select * from public.mark_students")).toEqual([]);
    expect(await q("select * from public.mark_students_search('990001', 2027)")).toEqual([]);
    expect(await q("select * from public.mark_students_summary()")).toEqual([]);
    await actAs(db, { ...operator, aal: "aal1" } as Actor);
    expect(await q("select * from public.mark_students")).toEqual([]);
    expect(await q("select * from public.mark_student_contacts")).toEqual([]);
  });

  test("nobody writes the tables directly", async () => {
    await actAs(db, operator);
    for (const sql of [
      "insert into public.mark_students (full_name, exam_year) values ('A', 2027)",
      "update public.mark_students set full_name = 'A' where true",
      "delete from public.mark_students where true",
      "insert into public.mark_student_contacts (student_id, email) values (gen_random_uuid(), 'a@example.test')",
      "update public.mark_student_contacts set email = 'a@example.test' where true",
      "delete from public.mark_student_contacts where true",
    ])
      expect(await outcome(db, sql), sql).toBe("42501");
  });
});

describe("the upload", () => {
  test("a check writes nothing, saving writes once, and a second save changes nothing", async () => {
    const rows = [row(101), row(102, { student_no: "" })];
    const before = await count();
    await actAs(db, operator);
    expect((await load(rows, false)).map((r) => r.outcome)).toEqual(["new", "new"]);
    expect(await count()).toBe(before);
    await actAs(db, operator);
    const saved = await load(rows);
    expect(saved.map((r) => r.outcome)).toEqual(["new", "new"]);
    expect(await student(saved[0].student_id!)).toMatchObject({ student_no: "990101", email: "s101@example.test" });
    expect(await count()).toBe(before + 2);
    await actAs(db, operator);
    expect((await load(rows)).map((r) => r.outcome)).toEqual(["same", "same"]);
    await asOwner(db);
    const log = await q(
      "select summary, details from public.activity_log where action = 'student_details.imported' and actor_id = $1 order by created_at desc limit 1",
      [(operator as { id: string }).id],
    );
    expect(log[0].details).toEqual({ new: 2, updated: 0, look: 0 });
    expect(JSON.stringify(log[0])).not.toContain("example.test");
  });

  test("an ID that arrives later is filled in, and the saved email is matched in any case", async () => {
    await actAs(db, operator);
    await load([row(110, { student_no: "" })]);
    const [r] = await load([row(110, { email: " S110@Example.TEST " })]);
    expect(r).toMatchObject({ outcome: "updated", changes: { student_no: [null, "990110"] } });
    expect(Object.keys(r.changes)).toEqual(["student_no"]);
  });

  test("empty cells never wipe saved details", async () => {
    await actAs(db, operator);
    await load([row(111)]);
    const [r] = await load([row(111, { student_no: "", district: "", papers_written: undefined })]);
    expect(r.outcome).toBe("same");
    expect(await student(r.student_id!)).toMatchObject({ student_no: "990111", district: "Galle", papers_written: 1 });
  });

  test("changed details are listed old and new", async () => {
    await actAs(db, operator);
    await load([row(112)]);
    const [r] = await load([row(112, { name: "New  Name ", exam_year: 2028, district: "Kandy", papers_written: 4 })]);
    expect(r.changes).toEqual({
      full_name: ["Student Example i", "New Name"],
      exam_year: [2027, 2028],
      district: ["Galle", "Kandy"],
      papers_written: [1, 4],
    });
    expect(await student(r.student_id!)).toMatchObject({ full_name: "New Name", name_key: "new name", exam_year: 2028 });
  });

  test("a different ID, or an ID that belongs to someone else, is left for a person to decide", async () => {
    await actAs(db, operator);
    await load([row(120), row(121), row(122, { student_no: "" })]);
    const before = await count();
    await actAs(db, operator);
    const out = await load([
      row(120, { student_no: "990129", district: "Matara" }),
      row(122, { student_no: "990120" }),
      row(123, { student_no: "990121" }),
    ]);
    expect(out.map((r) => r.outcome)).toEqual(["look", "look", "look"]);
    expect(out.map((r) => r.changes.reason)).toEqual([
      "The saved ID is 990120, the file says 990129",
      "ID 990120 belongs to another student",
      "ID 990121 belongs to another student",
    ]);
    expect(await count()).toBe(before);
    expect(await student(out[0].student_id!)).toMatchObject({ student_no: "990120", district: "Galle" });
  });

  test("the same email or ID twice in one file, and rows that cannot be read, are held back", async () => {
    const before = await count();
    await actAs(db, operator);
    const out = await load([
      row(130, { email: "twice@example.test" }),
      row(131, { email: "TWICE@example.test" }),
      row(132, { student_no: "990139" }),
      row(133, { student_no: "990139" }),
      row(134, { email: "" }),
      row(135, { name: "  " }),
      row(136, { exam_year: 1999 }),
      row(137, { student_no: "bad id!" }),
    ]);
    expect(out.map((r) => r.outcome)).toEqual(Array(8).fill("look"));
    expect(out.map((r) => r.changes.reason)).toEqual([
      "This email is in the file twice",
      "This email is in the file twice",
      "This ID is in the file twice",
      "This ID is in the file twice",
      "No email",
      "No name",
      "The exam year is not between 2020 and 2040",
      "The ID can only have letters, numbers, / and -",
    ]);
    expect(await count()).toBe(before);
  });

  test("a student a marker added at a hall gets their email and is no longer to check", async () => {
    const id = await walkIn("S Exampel", "990140");
    await actAs(db, operator);
    const [r] = await load([row(140)]);
    expect(r).toMatchObject({
      outcome: "updated",
      student_id: id,
      changes: { email: [null, "s140@example.test"], to_check: [true, false] },
    });
    expect(await student(id)).toMatchObject({ to_check: false, email: "s140@example.test", student_no: "990140" });
  });

  test("a row with the saved name put back fills the empty ID and keeps the name", async () => {
    await actAs(db, operator);
    const [{ student_id: id }] = await load([row(178, { student_no: "", name: "Saved Example" })]);
    const file = row(178, { name: "File Example" });
    const [checked] = await load([file], false);
    expect(Object.keys(checked.changes).sort()).toEqual(["full_name", "student_no"]);
    const [r] = await load([{ ...file, name: "Saved Example", seen: { student_no: [null, "990178"] } }]);
    expect(r.outcome).toBe("updated");
    expect(await student(id!)).toMatchObject({ full_name: "Saved Example", student_no: "990178" });
    // Someone corrected the name after the check, so the row is left for a person.
    await actAs(db, operator);
    const [late] = await load([row(178, { name: "Older Example", district: "Kandy", seen: { district: ["Galle", "Kandy"] } })]);
    expect(late).toMatchObject({ outcome: "look", changes: { reason: "Changed after the check" } });
  });

  test("papers written alone are updated", async () => {
    await actAs(db, operator);
    await load([row(141)]);
    const [r] = await load([row(141, { papers_written: 3 })]);
    expect(r).toMatchObject({ outcome: "updated", changes: { papers_written: [1, 3] } });
    expect(await student(r.student_id!)).toMatchObject({ papers_written: 3 });
  });

  test("a student someone corrected after the check is not overwritten", async () => {
    await actAs(db, operator);
    const [{ student_id: id }] = await load([row(142)]);
    const file = row(142, { papers_written: 2 });
    const [checked] = await load([file], false);
    expect(checked.changes).toEqual({ papers_written: [1, 2] });
    await save(id, "990142", "Corrected Example", "s142@example.test", 2028, "Matara");
    const [r] = await load([{ ...file, seen: checked.changes }]);
    expect(r).toMatchObject({ outcome: "look", changes: { reason: "Changed after the check" } });
    expect(await student(id!)).toMatchObject({ full_name: "Corrected Example", exam_year: 2028, papers_written: 1 });
  });

  test("saving what was checked works, and sending the same part again is safe", async () => {
    await actAs(db, operator);
    await load([row(143)]);
    const rows = [row(143, { papers_written: 2 }), row(144)];
    const checked = await load(rows, false);
    const seen = rows.map((r, i) => ({ ...r, seen: checked[i].changes }));
    expect((await load(seen)).map((r) => r.outcome)).toEqual(["updated", "new"]);
    expect((await load(seen)).map((r) => r.outcome)).toEqual(["same", "same"]);
  });

  test("a student added or removed after the check is not saved blindly", async () => {
    await actAs(db, operator);
    const [fresh] = await load([row(145)], false);
    await load([row(145, { name: "Added Meanwhile" })]);
    expect((await load([{ ...row(145), seen: fresh.changes }]))[0].outcome).toBe("look");
    const [{ student_id: gone }] = await load([row(146)]);
    const file = row(146, { papers_written: 2 });
    const [checked] = await load([file], false);
    await asOwner(db);
    await q("delete from public.mark_students where id = $1", [gone]);
    await actAs(db, operator);
    expect((await load([{ ...file, seen: checked.changes }]))[0].outcome).toBe("look");
  });

  test("two uploads at the same time never add a student twice", async () => {
    const other = await session();
    await actAs(db, operator);
    await actAs(other, operator);
    const rows = JSON.stringify([row(147)]);
    await db.query("begin");
    await db.query(IMPORT, [rows, true]);
    const second = other.query(IMPORT, [rows, true]);
    second.catch(() => {});
    await new Promise((done) => setTimeout(done, 100));
    await db.query("commit");
    expect((await second).rows[0].outcome).toBe("same");
    await other.end();
  });

  test("takes at most 1,000 rows, and only a list", async () => {
    await actAs(db, operator);
    const many = Array.from({ length: 1001 }, (_, i) => row(i, { email: `m${i}@example.test`, student_no: "" }));
    expect(await outcome(db, IMPORT, [JSON.stringify(many), false])).toBe("P0001");
    expect(await outcome(db, IMPORT, [JSON.stringify({}), false])).toBe("P0001");
  });
});

describe("names", () => {
  test("fancy letters are found with a plain search, and Sinhala names keep their letters", async () => {
    await actAs(db, operator);
    const out = await load([
      row(150, { name: "𝐍𝐚𝐝𝐞𝐞 𝐄𝐱𝐚𝐦𝐩𝐥𝐞" }),
      row(151, { name: "නදී උදාහරණ" }),
    ]);
    expect(await student(out[0].student_id!)).toMatchObject({ name_key: "nadee example", full_name: "𝐍𝐚𝐝𝐞𝐞 𝐄𝐱𝐚𝐦𝐩𝐥𝐞" });
    expect((await student(out[1].student_id!)).name_key).toBe("නදී උදාහරණ");
    await actAs(db, marker);
    expect((await q("select id from public.mark_students_search('nadee', 2027)"))[0].id).toBe(out[0].student_id);
    expect((await q("select id from public.mark_students_search('උදාහරණ', 2027)"))[0].id).toBe(out[1].student_id);
  });

  test("search takes words in any order, part of an ID, another year, and never treats % as a wildcard", async () => {
    await actAs(db, operator);
    const [a, b] = await load([
      row(160, { name: "Kasun Madeup Perera" }),
      row(161, { name: "Kasun Madeup Silva", exam_year: 2026 }),
    ]);
    await actAs(db, viewer);
    const ids = async (text: string, year: number | null) =>
      (await q("select id from public.mark_students_search($1, $2)", [text, year])).map((r) => r.id);
    expect(await ids("perera kasun", 2027)).toEqual([a.student_id]);
    expect(await ids("kasun madeup", 2027)).toEqual([a.student_id]);
    expect((await ids("kasun madeup", null)).sort()).toEqual([a.student_id, b.student_id].sort());
    expect(await ids("990160", 2027)).toEqual([a.student_id]);
    expect(await ids("99016", 2027)).toEqual([a.student_id]);
    expect(await ids("%", 2027)).toEqual([]);
    expect(await ids("  ", 2027)).toEqual([]);
  });
});

describe("one student by hand", () => {
  const add = "select public.mark_student_save($1, $2, $3, $4, $5, $6) as id";

  test("an Operator adds and corrects a student", async () => {
    await actAs(db, operator);
    const id = await save(null, " 990170 ", "  Amara  Example ", "Amara@Example.test", 2027, " Galle ");
    expect(await student(id)).toMatchObject({
      student_no: "990170",
      full_name: "Amara Example",
      email: "amara@example.test",
      district: "Galle",
      to_check: false,
    });
    await actAs(db, operator);
    await save(id, "", "Amara Example", "", 2026, "");
    expect(await student(id)).toMatchObject({ student_no: null, email: null, exam_year: 2026, district: "" });
  });

  test("saving a student to check means they were checked", async () => {
    const id = await walkIn("Hall Student", null);
    await actAs(db, operator);
    await save(id, "", "Hall Student", "", 2027, "");
    expect((await student(id)).to_check).toBe(false);
  });

  test("an old page never wipes what arrived meanwhile", async () => {
    await actAs(db, operator);
    const [{ student_id: id }] = await load([row(173, { student_no: "" })]);
    const [{ updated_at: seen }] = await q("select updated_at::text from public.mark_students where id = $1", [id]);
    await load([row(173)]);
    const stale = "select public.mark_student_save($1, '', 'Student Example', '', 2027, 'Kandy', null, $2::timestamptz)";
    await expect(db.query(stale, [id, seen])).rejects.toThrow("This student changed since you opened it");
    await expect(db.query(stale, [id, null])).rejects.toThrow("This student changed since you opened it");
    expect(await student(id!)).toMatchObject({ student_no: "990173", email: "s173@example.test", district: "Galle" });
  });

  test("explains what is wrong", async () => {
    await actAs(db, operator);
    await load([row(171), row(172)]);
    const why = async (params: unknown[]) => {
      try {
        await db.query(add, params);
        return "ok";
      } catch (err) {
        return (err as Error).message;
      }
    };
    expect(await why([null, "", " ", "", 2027, ""])).toBe("Enter the name.");
    expect(await why([null, "a b", "A Example", "", 2027, ""])).toBe("The ID can only have letters, numbers, / and -.");
    expect(await why([null, "", "A Example", "nope", 2027, ""])).toBe("Enter a full email address.");
    expect(await why([null, "", "A Example", "", 1999, ""])).toBe("The exam year must be between 2020 and 2040.");
    expect(await why([null, "990171", "A Example", "", 2027, ""])).toBe("Another student already has this ID.");
    expect(await why([null, "", "A Example", "s172@example.test", 2027, ""])).toBe("Another student already has this email.");
    expect(await why(["00000000-0000-4000-8000-000000000000", "", "A Example", "", 2027, ""])).toBe(
      "This student is no longer in the list.",
    );
  });
});

describe("merging two entries of one student", () => {
  const merge = "select public.mark_student_merge($1, $2)";

  test("keeps the official entry and fills its gaps", async () => {
    await actAs(db, operator);
    const [{ student_id: keep }] = await load([row(180, { student_no: "", district: "" })]);
    const from = await walkIn("Studnt Example", "990180");
    await actAs(db, operator);
    await q(merge, [from, keep]);
    expect(await student(keep!)).toMatchObject({ student_no: "990180", email: "s180@example.test", to_check: false });
    expect(await student(from)).toBeUndefined();
  });

  test("what only the removed entry has is kept", async () => {
    await actAs(db, operator);
    const [{ student_id: from }] = await load([row(184, { student_no: "", papers_written: 6 })]);
    await asOwner(db);
    const [{ id: centre }] = await q("insert into public.centres (name) values ('Merge Example') returning id");
    await q("update public.mark_students set centre_id = $1 where id = $2", [centre, from]);
    const keep = await walkIn("Studnt Example", "990184");
    await actAs(db, operator);
    await q(merge, [from, keep]);
    expect(await student(keep)).toMatchObject({
      full_name: "Studnt Example",
      student_no: "990184",
      email: "s184@example.test",
      district: "Galle",
      papers_written: 6,
    });
    expect((await q("select centre_id from public.mark_students where id = $1", [keep]))[0].centre_id).toBe(centre);
  });

  test("refuses two different IDs, two different emails, and the same student twice", async () => {
    await actAs(db, operator);
    const [a, b, c] = await load([row(181), row(182), row(183, { student_no: "" })]);
    expect(await outcome(db, merge, [a.student_id, b.student_id])).toBe("P0001");
    expect(await outcome(db, merge, [a.student_id, c.student_id])).toBe("P0001");
    expect(await outcome(db, merge, [a.student_id, a.student_id])).toBe("P0001");
    expect((await student(a.student_id!)).student_no).toBe("990181");
  });
});

test("the summary counts each year, those with no ID and those to check", async () => {
  await actAs(db, operator);
  await load([row(190, { exam_year: 2039 }), row(191, { exam_year: 2039, student_no: "" })]);
  await asOwner(db);
  await q("insert into public.mark_students (full_name, exam_year, to_check) values ('Hall Example', 2039, true)");
  await actAs(db, viewer);
  const rows = await q("select * from public.mark_students_summary()");
  expect(rows.find((r) => r.exam_year === 2039)).toEqual({ exam_year: 2039, students: 3, no_id: 2, to_check: 1 });
});

test("the older pages keep working, and A/L Results and the Marks desk open without the code", async () => {
  const has = async (access: Record<string, "edit" | "view">, page: string, aal: "aal1" | "aal2") => {
    const id = await createPerson(db, { pageAccess: access });
    await actAs(db, { kind: "user", id, aal });
    return (await q("select public.has_page($1) as ok", [page]))[0].ok;
  };
  for (const page of ["papers", "tasks", "classes", "notices", "student_results", "students", "fee_reminders", "tutes", "post", "class_ops", "al_results", "student_details", "marks"])
    expect(await has({ [page]: "view" }, page, "aal2"), page).toBe(true);
  expect(await has({ al_results: "view" }, "al_results", "aal1")).toBe(true);
  expect(await has({ student_details: "edit" }, "student_details", "aal1")).toBe(false);
  // Markers need no code either. An Operator does, on the Marks desk too.
  expect(await has({ marks: "edit" }, "marks", "aal1")).toBe(true);
  expect(await has({ marks: "edit", student_details: "edit" }, "marks", "aal1")).toBe(false);
});
