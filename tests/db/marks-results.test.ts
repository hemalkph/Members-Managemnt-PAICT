// Marks desk results: one student across exams, and a second look at a sample of the marks.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { scoreRow, rankRows, DEFAULT_GRADES } from "@/lib/marks/score";
import type { ExamConfig, SheetRow } from "@/lib/marks/types";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let operator: Actor & { id: string };
let anna: Actor & { id: string };
let viewer: Actor & { id: string };
let outsider: Actor & { id: string };
let batch: string;
let exam: string;
let mcq: string;
let essay: string;
let nextNo = 7001;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const message = async (sql: string, params: unknown[] = []) => {
  try {
    await db.query(sql, params);
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
};
const student = async (year = 2031) => {
  await asOwner(db);
  const no = `99${nextNo++}`;
  return (
    await q("insert into public.mark_students (full_name, student_no, exam_year) values ($1, $2, $3) returning id", [
      `Student Example ${no}`,
      no,
      year,
    ])
  )[0].id as string;
};
type Mark = number | "missing" | null;
/** Marks by Anna. null leaves the paper waiting. */
async function mark(id: string, m: Mark, e: Mark, who: Actor = anna) {
  await as(operator);
  await q("select public.mark_sheets_add($1, $2, null)", [exam, [id]]);
  await as(who);
  const rows = [[mcq, m] as const, [essay, e] as const].flatMap(([part_id, v]) =>
    v === null
      ? []
      : [
          {
            student_id: id,
            part_id,
            status: v === "missing" ? v : "marked",
            marks: v === "missing" ? null : v,
            version: 0,
          },
        ],
  );
  await q("select * from public.mark_save($1, $2::jsonb)", [exam, JSON.stringify(rows)]);
}
async function newExam(name: string, date: string) {
  await asOwner(db);
  exam = (
    await q("insert into public.exams (batch_id, name, exam_date) values ($1, $2, $3) returning id", [
      batch,
      name,
      date,
    ])
  )[0].id;
  [mcq, essay] = (
    await q(
      `insert into public.exam_parts (exam_id, name, max_marks, sort_order)
       values ($1, 'MCQ', 50, 1), ($1, 'SE & Essay', 50, 2) returning id`,
      [exam],
    )
  ).map((r) => r.id);
  await as(operator);
  await q("select public.mark_exam_open($1, 35, $2::jsonb, '[]'::jsonb)", [exam, JSON.stringify(DEFAULT_GRADES)]);
}
const sheetOf = async (id: string) => {
  await asOwner(db);
  return (await q("select id from public.mark_sheets where exam_id = $1 and student_id = $2", [exam, id]))[0]
    .id as string;
};

beforeAll(async () => {
  db = await session();
  const person = async (name: string, pageAccess: Record<string, "edit" | "view">) => ({
    kind: "user" as const,
    id: await createPerson(db, { name, pageAccess }),
    aal: "aal2" as const,
  });
  operator = await person("Olu Operator", { student_details: "edit", marks: "edit" });
  anna = await person("Anna Marker", { marks: "edit" });
  viewer = await person("Vera Viewer", { student_details: "view" });
  outsider = await person("Otto Outsider", {});
  await asOwner(db);
  const hall = (await q("insert into public.centres (name) values ('Results Example') returning id"))[0].id;
  await q("insert into public.mark_member_halls (user_id, centre_id) values ($1, $2)", [anna.id, hall]);
});
afterAll(() => db.end());

describe("one student across exams", () => {
  const PROGRESS = "select * from public.mark_student_progress($1)";
  beforeEach(async () => {
    await asOwner(db);
    batch = (await q("insert into public.batches (name) values ($1) returning id", [`2031 A/L ${nextNo}`]))[0].id;
  });

  test("each opened exam of their year, oldest first, with the same total and rank as the desk", async () => {
    const [a, b, c, d] = [await student(), await student(), await student(), await student()];
    await newExam("RFP 01", "2030-01-10");
    const first = exam;
    await mark(a, 40, 30);
    await mark(b, 45, "missing");
    await mark(c, 45, "missing");
    await mark(d, 20, null); // still waiting, so not counted
    await newExam("RFP 02", "2030-02-10");
    await mark(b, 10, 10);

    await as(viewer);
    const own = (id: string) => q(PROGRESS, [id]).then((rows) => rows.filter((r) => r.name.startsWith("RFP")));
    const rows = await own(a);
    expect(rows.map((r) => [r.name, r.on_exam])).toEqual([
      ["RFP 01", true],
      ["RFP 02", false],
    ]);
    expect(rows[0]).toMatchObject({
      exam_id: first,
      marked: 2,
      waiting: 0,
      total: "70.00",
      place: 1,
      students: 3,
      max_marks: "100.00",
    });
    expect(Number(rows[0].average)).toBeCloseTo((70 + 45 + 45) / 3, 1);
    expect(rows[1]).toMatchObject({ total: null, place: null, students: 1, average: "20.00" });
    expect((await own(b))[0]).toMatchObject({ total: "45.00", place: 2 });
    expect((await own(c))[0]).toMatchObject({ total: "45.00", place: 2 });
    expect((await own(d))[0]).toMatchObject({ marked: 1, waiting: 1, total: null, place: null });

    // The rules are written twice, here and in score.ts. They must agree.
    const config = {
      parts: [
        { id: "m", name: "MCQ", max: 50, kind: "mcq" },
        { id: "e", name: "Essay", max: 50, kind: "essay" },
      ],
      grades: DEFAULT_GRADES,
      passPercent: 35,
    } as unknown as ExamConfig;
    const desk = (
      [
        [a, 40, 30],
        [b, 45, "missing"],
        [c, 45, "missing"],
        [d, 20, null],
      ] as const
    ).map(([id, m, e]) => {
      const entry = (partId: string, v: Mark) => ({
        partId,
        status: v === null ? "waiting" : v === "missing" ? v : "marked",
        marks: typeof v === "number" ? v : null,
      });
      return {
        student: { id },
        centreId: null,
        entries: { m: entry("m", m), e: entry("e", e) },
      } as unknown as SheetRow;
    });
    const ranks = rankRows(desk, config).overall;
    for (const row of desk) {
      const [db1] = await own(row.student.id);
      expect(db1.place).toBe(ranks.get(row.student.id) ?? null);
      const score = scoreRow(row, config);
      expect(db1.total === null ? null : Number(db1.total)).toBe(score.state === "complete" ? score.total : null);
    }
  });

  test("an exam of another year shows only to those who wrote it, and absent has no place", async () => {
    const [other, same, away] = [await student(2032), await student(2032), await student()];
    await newExam("RFP 03", "2030-03-10");
    await mark(other, 30, 30);
    await mark(away, "missing", "missing");
    await as(viewer);
    expect((await q(PROGRESS, [other])).map((r) => r.exam_id)).toEqual([exam]);
    expect(await q(PROGRESS, [same])).toEqual([]);
    expect((await q(PROGRESS, [away])).find((r) => r.exam_id === exam)).toMatchObject({
      marked: 0,
      waiting: 0,
      total: null,
      place: null,
    });
  });

  test("only people who work with marks or students", async () => {
    const id = await student();
    for (const who of [outsider, { ...viewer, aal: "aal1" } as Actor, { kind: "anon" } as Actor]) {
      await as(who);
      expect(await outcome(db, PROGRESS, [id])).toBe("42501");
    }
  });
});

describe("second check", () => {
  const CHECK = "select * from public.mark_check_save($1, $2, $3)";
  const FIX = "select public.mark_check_fix($1, $2) as version";
  let id: string;
  let sheet: string;
  beforeEach(async () => {
    await asOwner(db);
    batch = (await q("insert into public.batches (name) values ($1) returning id", [`2031 A/L ${nextNo}`]))[0].id;
    await newExam(`RFP ${nextNo}`, "2030-05-10");
    id = await student();
    await mark(id, 12, null);
    sheet = await sheetOf(id);
  });
  const entry = async () => {
    await asOwner(db);
    return (
      await q("select marks, version, marked_by from public.mark_entries where sheet_id = $1 and part_id = $2", [
        sheet,
        mcq,
      ])
    )[0];
  };
  const check = async () => {
    await asOwner(db);
    return (await q("select * from public.mark_checks where sheet_id = $1", [sheet]))[0];
  };

  test("an equal mark agrees, another one shows the saved mark and changes nothing yet", async () => {
    await as(operator);
    expect(await q(CHECK, [sheet, mcq, 12])).toEqual([{ agrees: true, saved_marks: "12.00", version: 1 }]);
    expect(await q(CHECK, [sheet, mcq, 21])).toEqual([{ agrees: false, saved_marks: "12.00", version: 1 }]);
    expect(await entry()).toMatchObject({ marks: "12.00", version: 1 });
    expect(await check()).toMatchObject({
      check_marks: "21.00",
      saved_marks: "12.00",
      entry_version: 1,
      corrected: false,
      marked_by: anna.id,
      checked_by: operator.id,
    });
  });

  test("correcting keeps the marker, so their pay stays, and the history names who corrected", async () => {
    await as(operator);
    await q(CHECK, [sheet, mcq, 21]);
    expect(await q(FIX, [sheet, mcq])).toEqual([{ version: 2 }]);
    expect(await entry()).toEqual({ marks: "21.00", version: 2, marked_by: anna.id });
    expect(await check()).toMatchObject({ corrected: true, entry_version: 2 });
    const log = await q(
      "select old_marks, new_marks, changed_by from public.mark_entry_log where sheet_id = $1 order by id desc limit 1",
      [sheet],
    );
    expect(log).toEqual([{ old_marks: "12.00", new_marks: "21.00", changed_by: operator.id }]);
    await as(operator);
    expect(await message(FIX, [sheet, mcq])).toBe("Check this paper again first.");
    // Checked once more and equal: it is still a paper that was corrected.
    await q(CHECK, [sheet, mcq, 21]);
    expect(await check()).toMatchObject({ corrected: true });
  });

  test("a mark changed in between is never overwritten by an old check", async () => {
    await as(operator);
    await q(CHECK, [sheet, mcq, 21]);
    await as(anna);
    await q("select * from public.mark_save($1, $2::jsonb)", [
      exam,
      JSON.stringify([{ student_id: id, part_id: mcq, status: "marked", marks: 22, version: 1 }]),
    ]);
    await as(operator);
    expect(await message(FIX, [sheet, mcq])).toBe("Check this paper again first.");
    expect(await entry()).toMatchObject({ marks: "22.00", version: 2 });
  });

  test("refuses a waiting paper, an impossible mark, your own marking and a locked exam", async () => {
    await as(operator);
    expect(await message(CHECK, [sheet, essay, 10])).toBe("This paper is not marked.");
    expect(await message(CHECK, [sheet, mcq, 51])).toBe("The full marks are 50.");
    expect(await message(CHECK, [sheet, mcq, -1])).toBe("Type the mark on the paper.");
    expect(await message(CHECK, [sheet, mcq, null])).toBe("Type the mark on the paper.");
    expect(await message(CHECK, [sheet, mcq, 1.005])).toBe("Use up to two decimals.");
    const mine = await student();
    await mark(mine, 30, 30, operator);
    const own = await sheetOf(mine);
    await as(operator);
    expect(await message(CHECK, [own, mcq, 30])).toBe("Someone else must check the papers you marked.");
    await q("select * from public.mark_save($1, $2::jsonb)", [
      exam,
      JSON.stringify([{ student_id: id, part_id: essay, status: "missing", marks: null, version: 0 }]),
    ]);
    await q("select public.mark_exam_lock($1, true)", [exam]);
    expect(await message(CHECK, [sheet, mcq, 12])).toContain("is locked.");
  });

  test("only Operators check, correct and read the checks", async () => {
    await as(operator);
    await q(CHECK, [sheet, mcq, 21]);
    expect(await q("select 1 from public.mark_checks where sheet_id = $1", [sheet])).toHaveLength(1);
    expect(await outcome(db, "delete from public.mark_checks where true")).toBe("42501");
    for (const who of [anna, viewer, outsider]) {
      await as(who);
      expect(await outcome(db, CHECK, [sheet, mcq, 12])).toBe("42501");
      expect(await outcome(db, FIX, [sheet, mcq])).toBe("42501");
      expect(await q("select 1 from public.mark_checks")).toEqual([]);
    }
  });

  test("the migration runs twice and keeps the checks", async () => {
    await as(operator);
    await q(CHECK, [sheet, mcq, 12]);
    await asOwner(db);
    await db.query(readFileSync("supabase/migrations/20270117000096_marks_results.sql", "utf8"));
    expect(await check()).toBeTruthy();
  });
});
