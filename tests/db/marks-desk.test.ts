// Marks desk: entering marks, two people on one mark, sharing papers out, locking an exam.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let operator: Actor & { id: string };
let anna: Actor & { id: string };
let ben: Actor & { id: string };
let viewer: Actor & { id: string };
let outsider: Actor & { id: string };
let hall: string;
let online: string;

/** The exam of the test that is running. */
let exam: string;
let mcq: string;
let essay: string;
let examName: string;

type Edit = {
  student_id: string;
  part_id: string;
  status?: string;
  marks?: number | null;
  version?: number;
  centre_id?: string | null;
};
type Saved = {
  student_id: string;
  part_id: string;
  sheet_id: string | null;
  status: string | null;
  marks: string | null;
  version: number | null;
  result: string;
  reason: string | null;
  by_name: string | null;
};

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
/** The message of a refused call, or "ok". */
const message = async (sql: string, params: unknown[] = []) => {
  try {
    await db.query(sql, params);
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
};
const SAVE = "select * from public.mark_save($1, $2::jsonb)";
const full = (e: Edit) => ({ status: "marked", marks: null, version: 0, centre_id: null, ...e });
const save = async (...edits: Edit[]): Promise<Saved[]> => q(SAVE, [exam, JSON.stringify(edits.map(full))]);
const as = (who: Actor) => actAs(db, who);

let nextNo = 5001; // the student details tests use 990001 and up in the same database
/** Students with IDs in order. They are on the exam unless `on` is false. */
async function students(n: number, on = true, centre: string | null = null): Promise<string[]> {
  await asOwner(db);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [r] = await q(
      "insert into public.mark_students (full_name, student_no, exam_year, centre_id) values ($1, $2, 2027, $3) returning id",
      [`Student Example ${nextNo}`, `99${String(nextNo++).padStart(4, "0")}`, centre],
    );
    ids.push(r.id);
  }
  if (on) {
    await as(operator);
    await q("select public.mark_sheets_add($1, $2, null)", [exam, ids]);
  }
  return ids;
}
const entry = async (student: string, part: string) => {
  await asOwner(db);
  return (
    await q(
      `select e.*, s.centre_id from public.mark_entries e join public.mark_sheets s on s.id = e.sheet_id
       where s.exam_id = $1 and s.student_id = $2 and e.part_id = $3`,
      [exam, student, part],
    )
  )[0];
};
const sheet = async (student: string) => {
  await asOwner(db);
  return (await q("select * from public.mark_sheets where exam_id = $1 and student_id = $2", [exam, student]))[0];
};
const GRADES = JSON.stringify([
  { grade: "A", min: 75 },
  { grade: "B", min: 65 },
  { grade: "C", min: 55 },
  { grade: "S", min: 35 },
  { grade: "F", min: 0 },
]);
const OPEN = "select public.mark_exam_open($1, $2, $3::jsonb, $4::jsonb)";
async function newExam(open = true) {
  const batch = await createBatch(db);
  await asOwner(db);
  examName = `RFP ${String(nextNo).padStart(2, "0")}`;
  exam = (await q("insert into public.exams (batch_id, name) values ($1, $2) returning id", [batch, examName]))[0].id;
  [mcq, essay] = (
    await q(
      `insert into public.exam_parts (exam_id, name, max_marks, sort_order)
       values ($1, 'MCQ', 50, 1), ($1, 'SE & Essay', 100, 2) returning id`,
      [exam],
    )
  ).map((r) => r.id);
  if (open) {
    await as(operator);
    await q(OPEN, [exam, 35, GRADES, JSON.stringify([{ id: mcq, max: 50 }, { id: essay, max: 50 }])]);
  }
}

beforeAll(async () => {
  db = await session();
  const person = async (name: string, pageAccess: Record<string, "edit" | "view">) => ({
    kind: "user" as const,
    id: await createPerson(db, { name, pageAccess }),
    aal: "aal2" as const,
  });
  operator = await person("Olu Operator", { student_details: "edit", marks: "edit" });
  anna = await person("Anna Marker", { marks: "edit" });
  ben = await person("Ben Marker", { marks: "edit" });
  viewer = await person("Vera Viewer", { marks: "view" });
  outsider = await person("Otto Outsider", {});
  await asOwner(db);
  hall = (await q("insert into public.centres (name) values ('Hall Example') returning id"))[0].id;
  online = (await q("insert into public.centres (name) values ('Online Example') returning id"))[0].id;
  // A marker needs a hall. These two mark in every hall here; marker-halls.test.ts checks the limits.
  await q("insert into public.mark_member_halls (user_id, centre_id) select u, c from unnest($1::uuid[]) u, unnest($2::uuid[]) c", [
    [anna.id, ben.id],
    [hall, online],
  ]);
});
beforeEach(() => newExam());
afterAll(() => db.end());

describe("who can do what", () => {
  test("only an Operator opens, locks, adds students, gives papers out and sets paper counts", async () => {
    const [s] = await students(1);
    const calls: [string, unknown[]][] = [
      [OPEN, [exam, 35, GRADES, "[]"]],
      ["select public.mark_exam_lock($1, true)", [exam]],
      ["select public.mark_exam_remove($1)", [exam]],
      ["select public.mark_sheets_add($1, $2, null)", [exam, [s]]],
      ["select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [s], ben.id]],
      ["select * from public.mark_share($1, $2, $3)", [exam, [mcq], [ben.id]]],
      ["select public.mark_count_set($1, $2, $3, 5)", [exam, hall, mcq]],
    ];
    for (const who of [anna, viewer, outsider]) {
      await as(who);
      for (const [sql, params] of calls) expect(await outcome(db, sql, params), sql).toBe("42501");
    }
  });

  test("a viewer reads and cannot change anything, an outsider sees nothing", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 30 });
    for (const who of [viewer, outsider]) {
      await as(who);
      expect(await outcome(db, SAVE, [exam, "[]"])).toBe("42501");
      expect(await outcome(db, "select public.mark_sheet_set($1, '[]')", [exam])).toBe("42501");
      expect(await outcome(db, "select public.mark_student_add($1, 'A Example', null, null)", [exam])).toBe("42501");
    }
    for (const table of ["mark_exams", "mark_sheets", "mark_entries", "mark_entry_log"]) {
      await as(viewer);
      expect((await q(`select 1 from public.${table}`)).length, table).toBeGreaterThan(0);
      await as(outsider);
      expect(await q(`select 1 from public.${table}`), table).toEqual([]);
    }
    expect(await q("select * from public.mark_team()")).toEqual([]);
    expect(await outcome(db, "select public.mark_changes($1, null)", [exam])).toBe("42501");
    await as({ ...operator, aal: "aal1" } as Actor);
    expect(await outcome(db, SAVE, [exam, "[]"])).toBe("42501");
  });

  test("nobody writes the tables directly, and a visitor can call nothing", async () => {
    await as(operator);
    for (const table of ["mark_exams", "mark_sheets", "mark_entries", "mark_entry_log", "mark_paper_counts"]) {
      expect(await outcome(db, `delete from public.${table} where true`), table).toBe("42501");
      expect(await outcome(db, `insert into public.${table} default values`), table).toBe("42501");
    }
    await as({ kind: "anon" });
    for (const sql of [
      "select * from public.mark_team()",
      "select * from public.mark_sheets",
      "select public.mark_exam_remove(gen_random_uuid())",
    ])
      expect(await outcome(db, sql)).toBe("42501");
  });
});

describe("entering marks", () => {
  test("the first mark puts the student on the exam, gives them to the marker and remembers the hall", async () => {
    const [s, known] = await students(2, false);
    await asOwner(db);
    await q("update public.mark_students set centre_id = $2 where id = $1", [known, online]);
    await as(anna);
    const [r] = await save({ student_id: s, part_id: mcq, marks: 21.75, centre_id: hall });
    await save({ student_id: known, part_id: mcq, marks: 10, centre_id: hall });
    expect(r).toMatchObject({ result: "saved", status: "marked", marks: "21.75", version: 1, reason: null });
    expect(await entry(s, mcq)).toMatchObject({ assigned_to: anna.id, marked_by: anna.id, centre_id: hall });
    expect(await entry(known, mcq)).toMatchObject({ centre_id: hall });
    const centres = await q("select id, centre_id from public.mark_students where id = any($1)", [[s, known]]);
    expect(Object.fromEntries(centres.map((c) => [c.id, c.centre_id]))).toEqual({ [s]: hall, [known]: online });
  });

  test("sending the same mark again changes nothing", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 30 });
    const [again] = await save({ student_id: s, part_id: mcq, marks: 30 });
    expect(again).toMatchObject({ result: "saved", version: 1 });
    await asOwner(db);
    const log = await q("select * from public.mark_entry_log where sheet_id = $1", [(await sheet(s)).id]);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ old_status: "waiting", new_status: "marked", new_marks: "30.00", changed_by: anna.id });
  });

  test("a marker cannot change another marker's paper, an Operator can", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 30 });
    await as(ben);
    expect((await save({ student_id: s, part_id: mcq, marks: 31, version: 1 }))[0]).toMatchObject({
      result: "not_yours",
      marks: "30.00",
      by_name: "Anna Marker",
    });
    await as(operator);
    expect((await save({ student_id: s, part_id: mcq, marks: 32, version: 1 }))[0]).toMatchObject({
      result: "saved",
      version: 2,
    });
    expect(await entry(s, mcq)).toMatchObject({ marks: "32.00", assigned_to: anna.id, marked_by: operator.id });
  });

  test("two different marks from an old page are a clash, and nothing is overwritten", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 30 });
    await as(operator);
    expect((await save({ student_id: s, part_id: mcq, marks: 40, version: 0 }))[0]).toMatchObject({
      result: "clash",
      marks: "30.00",
      version: 1,
      by_name: "Anna Marker",
    });
    expect((await entry(s, mcq)).marks).toBe("30.00");
  });

  test("two people saving the same mark at once get one save and one clash", async () => {
    const [s] = await students(1, false);
    const other = await session();
    await as(anna);
    await actAs(other, operator);
    await db.query("begin");
    await save({ student_id: s, part_id: mcq, marks: 30 });
    const second = other.query(SAVE, [exam, JSON.stringify([full({ student_id: s, part_id: mcq, marks: 33 })])]);
    await db.query("commit");
    expect((await second).rows[0]).toMatchObject({ result: "clash", marks: "30.00" });
    await other.end();
  });

  test("each mark is answered by itself, so a bad one never stops the good ones", async () => {
    const [a, b, c] = await students(3);
    await as(ben);
    await save({ student_id: a, part_id: mcq, marks: 12 });
    await as(anna);
    const rows = await save(
      { student_id: a, part_id: mcq, marks: 13, version: 1 },
      { student_id: b, part_id: mcq, marks: 51 },
      { student_id: c, part_id: mcq, marks: 45 },
    );
    const by = Object.fromEntries(rows.map((r) => [r.student_id, [r.result, r.reason]]));
    expect(by).toEqual({ [a]: ["not_yours", null], [b]: ["refused", "The full marks are 50"], [c]: ["saved", null] });
    expect((await entry(b, mcq))?.marks ?? null).toBeNull();
  });

  test("the reasons for a refused mark", async () => {
    const [s] = await students(1);
    const mine = { exam, examName };
    await newExam();
    const otherPart = mcq;
    exam = mine.exam;
    const [part] = await q("select id from public.exam_parts where exam_id = $1 and name = 'MCQ'", [exam]);
    await as(anna);
    const reason = async (e: Partial<Edit>) =>
      (await save({ student_id: s, part_id: part.id, marks: 10, ...e }))[0].reason;
    expect(await reason({ status: "missing" })).toBe("A paper they did not write cannot have a mark");
    expect(await reason({ status: "waiting" })).toBe("A paper they did not write cannot have a mark");
    expect(await reason({ part_id: otherPart })).toBe(`This part is not in ${mine.examName}`);
    expect(await reason({ student_id: exam })).toBe("This student is no longer in the list");
    expect(await reason({ marks: -1 })).toBe("A mark cannot be below 0");
    expect(await reason({ marks: 10.555 })).toBe("Use up to two decimals");
    expect(await reason({ marks: null })).toBe("Type a mark");
    expect(await reason({ status: "done" })).toBe("Type a mark");
    expect(await outcome(db, SAVE, [exam, "{}"])).toBe("P0001");
    const many = Array.from({ length: 201 }, () => full({ student_id: s, part_id: part.id, marks: 1 }));
    expect(await outcome(db, SAVE, [exam, JSON.stringify(many)])).toBe("P0001");
  });

  test("clearing a mark gives an unassigned paper back, and a given paper stays with its marker", async () => {
    const [free, given] = await students(2);
    await as(operator);
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [given], anna.id]);
    await as(anna);
    for (const s of [free, given]) {
      await save({ student_id: s, part_id: mcq, marks: 5 });
      await save({ student_id: s, part_id: mcq, status: "waiting", marks: null, version: 1 });
    }
    expect(await entry(free, mcq)).toMatchObject({ status: "waiting", assigned_to: null, marked_by: null });
    expect(await entry(given, mcq)).toMatchObject({ status: "waiting", assigned_to: anna.id, marked_by: null });
  });

  test("Did not write does not take the paper for the person who set it", async () => {
    const [s] = await students(1);
    await as(operator);
    await save({ student_id: s, part_id: mcq, status: "missing" });
    await as(anna);
    expect((await save({ student_id: s, part_id: mcq, marks: 9, version: 1 }))[0].result).toBe("saved");
  });
});

describe("opening and locking an exam", () => {
  test("opening sets the full marks, pass mark and grades, and can be changed later", async () => {
    await as(operator);
    expect((await q("select max_marks from public.exam_parts where id = $1", [essay]))[0].max_marks).toBe("50.00");
    await q(OPEN, [exam, 40, GRADES, "[]"]);
    expect((await q("select pass_percent, state from public.mark_exams where exam_id = $1", [exam]))[0]).toEqual({
      pass_percent: "40.00",
      state: "open",
    });
    expect(await message(OPEN, [exam, 120, GRADES, "[]"])).toBe("The pass mark must be between 0 and 100.");
    const upsideDown = JSON.stringify([{ grade: "F", min: 0 }, { grade: "A", min: 75 }]);
    for (const bad of ["[]", "{}", '[{"grade":"A","min":75}]', upsideDown, '[{"grade":"TOOLONG","min":0}]'])
      expect(await message(OPEN, [exam, 35, bad, "[]"])).toBe("Check the grades. The lowest one must start at 0.");
    const alien = JSON.stringify([{ id: operator.id, max: 50 }]);
    expect(await message(OPEN, [exam, 35, GRADES, alien])).toContain("part is not in");
  });

  test("an exam that is not open takes no marks", async () => {
    await newExam(false);
    const [s] = await students(1, false);
    await as(anna);
    expect(await message(SAVE, [exam, JSON.stringify([full({ student_id: s, part_id: mcq, marks: 1 })])])).toBe(
      "This exam is not open for marking.",
    );
  });

  test("locking waits until no paper is waiting, then marks are refused until it is unlocked", async () => {
    const [a, b] = await students(2);
    await as(anna);
    await save({ student_id: a, part_id: mcq, marks: 30 }, { student_id: a, part_id: essay, marks: 20 });
    await save({ student_id: b, part_id: mcq, marks: 30 });
    await as(operator);
    const lock = (on: boolean) => message("select public.mark_exam_lock($1, $2)", [exam, on]);
    expect(await lock(true)).toBe("1 paper is still waiting.");
    await save({ student_id: b, part_id: essay, status: "missing" });
    expect(await lock(true)).toBe("ok");

    const tries: Edit[] = [
      { student_id: a, part_id: mcq, marks: 31, version: 1 },
      { student_id: b, part_id: mcq, marks: 31, version: 1 },
    ];
    await as(anna);
    expect((await save(...tries)).map((r) => [r.result, r.reason])).toEqual([
      ["refused", `${examName} is locked`],
      ["refused", `${examName} is locked`],
    ]);
    await as(operator);
    for (const [sql, params] of [
      ["select public.mark_sheets_add($1, $2, null)", [exam, [a]]],
      ["select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], [a], anna.id]],
      ["select * from public.mark_share($1, $2, $3)", [exam, [mcq], [anna.id]]],
      ["select public.mark_sheet_set($1, $2::jsonb)", [exam, JSON.stringify([{ student_id: a, remarks: "x" }])]],
      ["select public.mark_student_add($1, 'A Example', null, null)", [exam]],
      [OPEN, [exam, 35, GRADES, "[]"]],
    ] as [string, unknown[]][])
      expect(await message(sql, params), sql).toBe(`${examName} is locked.`);
    expect(await message("select public.mark_sheet_remove($1)", [(await sheet(a)).id])).not.toBe("ok");
    await as(operator);
    expect(await lock(false)).toBe("ok");
    await as(anna);
    expect((await save(...tries)).map((r) => r.result)).toEqual(["saved", "saved"]);
    await asOwner(db);
    const log = await q("select action from public.activity_log where entity_id = $1 order by id", [exam]);
    expect(log.map((l) => l.action)).toEqual(["marks.opened", "marks.locked", "marks.unlocked"]);
  });

  test("full marks never go below a saved mark, and a part with marks cannot be removed", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 45 });
    await as(operator);
    expect(await message(OPEN, [exam, 35, GRADES, JSON.stringify([{ id: mcq, max: 40 }])])).toBe(
      "Some students already have more than 40 marks for MCQ.",
    );
    await asOwner(db);
    expect(await outcome(db, "update public.exam_parts set max_marks = 40 where id = $1", [mcq])).toBe("P0001");
    expect(await outcome(db, "update public.exam_parts set max_marks = 45 where id = $1", [mcq])).toBe("ok");
    expect(await outcome(db, "delete from public.exam_parts where id = $1", [mcq])).toBe("23503");
    const triggers = await q("select tgname from pg_trigger where tgrelid = 'public.exam_parts'::regclass and not tgisinternal");
    expect(triggers.map((t) => t.tgname)).toEqual(
      expect.arrayContaining(["exam_parts_guard_max", "exam_parts_guard_mark_max"]),
    );
  });
});

describe("removing an exam from the desk", () => {
  const REMOVE = "select public.mark_exam_remove($1)";
  const left = async () => {
    await asOwner(db);
    return (
      await q(
        `select (select count(*)::int from public.mark_exams where exam_id = $1) as desk,
           (select count(*)::int from public.mark_sheets where exam_id = $1) as sheets,
           (select count(*)::int from public.mark_paper_counts where exam_id = $1) as counts,
           (select count(*)::int from public.exam_parts where exam_id = $1) as parts`,
        [exam],
      )
    )[0];
  };

  test("the list goes, the exam and the students stay, and it can be opened again", async () => {
    const list = await students(2);
    await as(operator);
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [mcq], list, anna.id]);
    await q("select public.mark_count_set($1, $2, $3, 5)", [exam, hall, mcq]);
    expect(await message(REMOVE, [exam])).toBe("ok");
    expect(await left()).toEqual({ desk: 0, sheets: 0, counts: 0, parts: 2 });
    expect(await q("select 1 from public.mark_students where id = any($1)", [list])).toHaveLength(2);
    const log = await q("select action, summary from public.activity_log where entity_id = $1 order by id", [exam]);
    expect(log.at(-1)).toEqual({ action: "marks.removed", summary: `Removed ${examName} from the Marks desk` });
    await as(operator);
    expect(await message(REMOVE, [exam])).toBe("This exam is not open for marking.");
    expect(await message(OPEN, [exam, 35, GRADES, "[]"])).toBe("ok");
  });

  test("one finished paper, or a lock, keeps the exam", async () => {
    const [a, b] = await students(2);
    await as(anna);
    await save({ student_id: a, part_id: mcq, status: "missing" });
    await as(operator);
    expect(await message(REMOVE, [exam])).toBe("1 paper already has a mark. Clear it first.");
    await save({ student_id: b, part_id: mcq, marks: 0 });
    expect(await message(REMOVE, [exam])).toBe("2 papers already have marks. Clear them first.");
    expect(await left()).toMatchObject({ desk: 1, sheets: 2 });

    await newExam();
    await as(operator);
    await q("select public.mark_exam_lock($1, true)", [exam]);
    expect(await message(REMOVE, [exam])).toBe(`${examName} is locked.`);
  });
});

describe("giving papers to markers", () => {
  const share = (parts: string[], users: string[], centre: string | null = null, counts: number[] | null = null) =>
    q("select * from public.mark_share($1, $2, $3, $4, $5)", [exam, parts, users, centre, counts]);
  const owners = async (ids: string[], part: string) => {
    const out: (string | null)[] = [];
    for (const s of ids) out.push((await entry(s, part))?.assigned_to ?? null);
    return out;
  };

  test("papers are split in Student ID order, and papers already given or marked are left alone", async () => {
    const all = await students(8);
    const [done, ...ids] = all;
    await as(anna);
    await save({ student_id: done, part_id: mcq, marks: 1 });
    await as(operator);
    const given = await share([mcq], [anna.id, ben.id, operator.id]);
    expect(given.map((g) => [g.user_id, g.given])).toEqual([
      [anna.id, 3],
      [ben.id, 2],
      [operator.id, 2],
    ]);
    expect(given[0].students).toEqual(ids.slice(0, 3));
    expect(await owners(ids, mcq)).toEqual([anna, anna, anna, ben, ben, operator, operator].map((p) => p.id));
    const notes = await q(
      "select user_id, link from public.notifications where kind = 'marks.given' and link like '%' || $1",
      [exam],
    );
    // Nobody is told about papers they gave themselves.
    expect(notes.map((n) => n.user_id).sort()).toEqual([anna.id, ben.id].sort());
    await as(operator);
    expect(await share([mcq], [anna.id])).toEqual([]);
  });

  test("a hall and chosen amounts", async () => {
    const atHall = await students(3, true, hall);
    const elsewhere = await students(1, true, online);
    await as(operator);
    await share([mcq], [anna.id, ben.id], hall, [1, 2]);
    expect(await owners([...atHall, ...elsewhere], mcq)).toEqual([anna.id, ben.id, ben.id, null]);
    await as(operator);
    expect(await message("select * from public.mark_share($1, $2, $3, $4, $5)", [exam, [essay], [anna.id], hall, [4]])).toBe(
      "There are only 3 students to share out.",
    );
    expect(await message("select * from public.mark_share($1, $2, $3)", [exam, [essay], [viewer.id]])).toBe(
      "Vera Viewer cannot enter marks. Give them a hall first.",
    );
  });

  test("both papers of one student go to the same marker", async () => {
    const [half, a, b] = await students(3);
    await as(ben);
    await save({ student_id: half, part_id: mcq, marks: 1 });
    await as(operator);
    await share([mcq, essay], [anna.id, ben.id]);
    expect(await owners([half, a, b], mcq)).toEqual([ben.id, anna.id, ben.id]);
    expect(await owners([half, a, b], essay)).toEqual([null, anna.id, ben.id]);
  });

  test("give, give to someone else and take back, only while a paper is waiting", async () => {
    const [a, b] = await students(2);
    const give = (who: string | null) =>
      q("select public.mark_assign($1, $2, $3, $4) as n", [exam, [mcq, essay], [a, b], who]);
    await as(operator);
    expect((await give(null))[0].n).toBe(0);
    expect((await give(anna.id))[0].n).toBe(4);
    await as(anna);
    await save({ student_id: a, part_id: mcq, marks: 10 });
    await as(operator);
    expect((await give(ben.id))[0].n).toBe(3);
    expect(await owners([a, b], mcq)).toEqual([anna.id, ben.id]);
    await as(operator);
    expect((await give(null))[0].n).toBe(3);
    expect(await owners([a, b], essay)).toEqual([null, null]);
    expect(await entry(b, mcq)).toMatchObject({ assigned_by: null, assigned_at: null });
  });

  test("the team shows roles, marking people first, and days off only to an Operator", async () => {
    await asOwner(db);
    const [section] = await q("insert into public.sections (name) values ('Marking example') returning id");
    const [role] = await q("insert into public.roles (section_id, name) values ($1, 'Paper Marking Admin') returning id", [
      section.id,
    ]);
    await q("insert into public.member_roles (user_id, role_id) values ($1, $2)", [ben.id, role.id]);
    await q(
      `insert into public.member_days_off (user_id, day_from, day_to, note)
       values ($1, current_date + 1, current_date + 2, 'private reason'), ($1, current_date + 40, current_date + 41, '')`,
      [ben.id],
    );
    await as(operator);
    const team = await q("select * from public.mark_team()");
    expect(team[0]).toMatchObject({
      id: ben.id,
      full_name: "Ben Marker",
      role_names: ["Paper Marking Admin"],
      marking_role: true,
      can_edit: true,
    });
    expect(team[0].days_off).toHaveLength(1);
    expect(Object.keys(team[0].days_off[0]).sort()).toEqual(["from", "to"]);
    expect(team.map((t) => t.id)).not.toContain(viewer.id);
    await as(anna);
    expect((await q("select * from public.mark_team()")).every((t) => t.days_off.length === 0)).toBe(true);
    await asOwner(db);
    await q("delete from public.member_roles where role_id = $1", [role.id]);
  });
});

describe("students on the exam", () => {
  test("adding students uses their own hall when none is chosen, and adds each once", async () => {
    const [a, b] = await students(2, false, hall);
    const add = (ids: string[], centre: string | null) =>
      q("select public.mark_sheets_add($1, $2, $3) as n", [exam, ids, centre]);
    await as(operator);
    expect((await add([a], null))[0].n).toBe(1);
    expect((await add([a, b, b], online))[0].n).toBe(1);
    expect([(await sheet(a)).centre_id, (await sheet(b)).centre_id]).toEqual([hall, online]);
  });

  test("a hall and a remark are set alone or together, for new and existing students", async () => {
    const [a] = await students(1);
    const [b] = await students(1, false);
    const set = (rows: unknown[]) => q("select public.mark_sheet_set($1, $2::jsonb) as n", [exam, JSON.stringify(rows)]);
    await as(anna);
    await set([{ student_id: a, centre_id: hall }, { student_id: b, remarks: "  Page 3 torn " }]);
    await set([{ student_id: a, remarks: "Late" }]);
    expect(await sheet(a)).toMatchObject({ centre_id: hall, remarks: "Late" });
    expect(await sheet(b)).toMatchObject({ centre_id: null, remarks: "Page 3 torn", added_by: anna.id });
    await as(operator);
    await set([{ student_id: a, centre_id: null }]);
    expect((await sheet(a)).centre_id).toBeNull();
    await as(anna);
    expect(await outcome(db, "select public.mark_sheet_set($1, $2::jsonb)", [exam, JSON.stringify([{ student_id: a, remarks: "x".repeat(301) }])])).toBe("P0001");
  });

  test("only a student without marks can be taken off, by an Operator or by whoever added them", async () => {
    const [byOperator, marked, missing] = await students(3);
    const asRemove = async (who: Actor, student: string) => {
      const { id } = await sheet(student);
      await as(who);
      return message("select public.mark_sheet_remove($1)", [id]);
    };
    await as(anna);
    await save({ student_id: marked, part_id: mcq, marks: 3 }, { student_id: missing, part_id: mcq, status: "missing" });
    const [mine] = await q("select public.mark_student_add($1, 'Walk In Example', null, $2) as id", [exam, hall]);
    expect(await asRemove(anna, byOperator)).toBe("Only an Operator can take this student off the exam.");
    expect(await asRemove(operator, marked)).toBe("This student already has marks.");
    expect(await asRemove(operator, missing)).toBe("This student already has marks.");
    expect(await asRemove(anna, mine.id)).toBe("ok");
    expect(await asRemove(operator, byOperator)).toBe("ok");
    expect(await sheet(byOperator)).toBeUndefined();
  });

  test("a new student is marked To check, and a known ID gives the saved student", async () => {
    const [known] = await students(1, false);
    await asOwner(db);
    const [{ student_no }] = await q("select student_no from public.mark_students where id = $1", [known]);
    const add = async (name: string, no: string | null) =>
      (await q("select public.mark_student_add($1, $2, $3, $4) as id", [exam, name, no, hall]))[0].id;
    await as(anna);
    expect(await add("Someone Example", ` ${student_no} `)).toBe(known);
    const fresh = await add(" New   Example ", null);
    await asOwner(db);
    expect((await q("select full_name, to_check, centre_id, exam_year from public.mark_students where id = $1", [fresh]))[0]).toMatchObject({
      full_name: "New Example",
      to_check: true,
      centre_id: hall,
    });
    expect((await sheet(fresh)).centre_id).toBe(hall);
    await as(anna);
    expect(await message("select public.mark_student_add($1, ' ', null, null)", [exam])).toBe("Enter the name.");
    expect(await message("select public.mark_student_add($1, 'A Example', '!!', null)", [exam])).toContain("The ID can only have");
  });

  test("merging two entries of one student moves the marks", async () => {
    const [from, into] = await students(2, false);
    await asOwner(db);
    await q("update public.mark_students set student_no = null where id = $1", [from]);
    await as(anna);
    await save({ student_id: from, part_id: mcq, marks: 22 });
    // The LMS student is on the exam too, with nothing marked. That empty place makes way.
    await as(operator);
    await q("select public.mark_sheets_add($1, $2, null)", [exam, [into]]);
    await q("select public.mark_student_merge($1, $2)", [from, into]);
    expect((await entry(into, mcq)).marks).toBe("22.00");

    const [x, y] = await students(2, false);
    await asOwner(db);
    await q("update public.mark_students set student_no = null where id = $1", [x]);
    await as(anna);
    await save({ student_id: x, part_id: mcq, marks: 1 }, { student_id: y, part_id: mcq, marks: 2 });
    await as(operator);
    expect(await message("select public.mark_student_merge($1, $2)", [x, y])).toBe(
      `Both entries have marks in ${examName}. Clear one of them first.`,
    );
  });
});

describe("live changes and paper counts", () => {
  type Changes = {
    now: string;
    state: string;
    sheets: { id: string; centre_id: string | null; remarks: string }[];
    entries: { sheet_id: string; part_id: string; marks: number | null; assigned_to: string | null }[];
    counts: { received: number }[];
    sheets_key: string;
  };
  const changes = async (since: string | null): Promise<Changes> =>
    (await q("select public.mark_changes($1, $2) as c", [exam, since]))[0].c;
  /** Make everything on the exam look old, so only what a test changes is new. */
  const age = async () => {
    await asOwner(db);
    for (const t of ["mark_sheets", "mark_entries"])
      await q(`update public.${t} set updated_at = now() - interval '1 hour' where true`);
    await as(viewer);
    return (await changes(null)).now;
  };

  test("a changed mark, hall, owner and the lock all arrive, and a quiet exam sends nothing", async () => {
    const [a, b, c] = await students(3);
    await as(anna);
    await save(...[a, b, c].map((s) => ({ student_id: s, part_id: mcq, marks: 1 })));
    const since = await age();
    const quiet = await changes(since);
    expect([quiet.sheets, quiet.entries, quiet.state]).toEqual([[], [], "open"]);

    await as(anna);
    await save({ student_id: a, part_id: mcq, marks: 2, version: 1 });
    await q("select public.mark_sheet_set($1, $2::jsonb)", [exam, JSON.stringify([{ student_id: b, centre_id: hall }])]);
    await as(operator);
    await q("select public.mark_assign($1, $2, $3, $4)", [exam, [essay], [c], ben.id]);
    await q("select public.mark_count_set($1, $2, $3, 40)", [exam, hall, mcq]);
    const got = await changes(since);
    expect(got.entries.map((e) => [e.marks, e.assigned_to]).sort()).toEqual([[2, anna.id], [null, ben.id]].sort());
    expect(got.sheets.map((s) => s.centre_id)).toEqual([hall]);
    expect(got.counts).toMatchObject([{ received: 40 }]);
    expect(got.sheets_key).toBe(quiet.sheets_key);
  });

  test("a save that finished a moment before the last look is not missed", async () => {
    const [s] = await students(1);
    await as(anna);
    await save({ student_id: s, part_id: mcq, marks: 1 });
    await asOwner(db);
    await q("update public.mark_entries set updated_at = now() - interval '3 seconds' where part_id = $1", [mcq]);
    const { now } = (await q("select now()::text as now"))[0];
    await as(viewer);
    expect((await changes(now)).entries).toHaveLength(1);
  });

  test("taking a student off or merging one changes the list key", async () => {
    const [a] = await students(2);
    await as(operator);
    const before = (await changes(null)).sheets_key;
    const { id } = await sheet(a);
    await as(operator);
    await q("select public.mark_sheet_remove($1)", [id]);
    expect((await changes(null)).sheets_key).not.toBe(before);
  });

  test("a paper count is set, changed and removed", async () => {
    const set = (n: number | null) => message("select public.mark_count_set($1, $2, $3, $4)", [exam, hall, mcq, n]);
    await as(operator);
    await set(40);
    await set(41);
    expect((await q("select received from public.mark_paper_counts where exam_id = $1", [exam]))[0].received).toBe(41);
    expect(await set(-1)).toBe("Type a number between 0 and 5,000.");
    await set(null);
    expect(await q("select received from public.mark_paper_counts where exam_id = $1", [exam])).toEqual([]);
  });
});

describe("exporting", () => {
  const EXPORT = "select public.mark_exported($1, $2, $3, $4)";
  const last = async () => {
    await asOwner(db);
    return (await q("select actor_id, summary, details from public.activity_log where action = 'marks.exported' and entity_id = $1 order by id desc limit 1", [exam]))[0];
  };
  test("an Operator's export is written down", async () => {
    await as(operator);
    await q(EXPORT, [exam, "lms", 72, false]);
    expect((await last()).summary).toBe(`Exported the marks of 72 students in ${examName} for the LMS`);
    await as(operator);
    await q(EXPORT, [exam, "excel", 1, true]);
    expect(await last()).toEqual({
      actor_id: operator.kind === "user" && operator.id,
      summary: `Exported the marks of 1 student in ${examName}, with their emails`,
      details: { kind: "excel", students: 1, emails: true },
    });
  });
  test("markers and viewers cannot, and an empty or unknown export is refused", async () => {
    for (const who of [anna, viewer, outsider]) {
      await as(who);
      expect(await message(EXPORT, [exam, "lms", 1, false])).toBe("Only an Operator can do this.");
    }
    await as(operator);
    expect(await message(EXPORT, [exam, "lms", 0, false])).toBe("There is nothing to export.");
    expect(await message(EXPORT, [exam, "pdf", 1, false])).toBe("There is nothing to export.");
    await newExam(false);
    await as(operator);
    expect(await message(EXPORT, [exam, "lms", 1, false])).toBe("This exam is not open for marking.");
  });
});
