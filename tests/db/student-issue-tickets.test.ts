// Student issues like the Excel sheet: ticket numbers, the four statuses, one cell at a time, and the rows already there.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270222000132_student_issue_tickets.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let other: pg.Client;
let owner: Person;
let kasun: Person;
let nimali: Person;
let outsider: Person;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal2",
});
const NEW = "select public.student_issue_new($1, $2, $3, $4, $5, $6, 'words of the student', $7) as ticket";
const add = async (who: Actor, more: { id?: string; year?: number | null; name?: string; phone?: string; no?: string; kind?: string; for?: string } = {}) => {
  const id = more.id ?? randomUUID();
  await as(who);
  const [{ ticket }] = await q(NEW, [
    id, more.year === undefined ? 2027 : more.year, more.name ?? "Student Example", more.phone ?? "", more.no ?? "", more.kind ?? "payment", more.for ?? null,
  ]);
  return { id, ticket: ticket as string };
};
const row = async (id: string) => {
  await asOwner(db);
  return (await q("select * from public.student_issues where id = $1", [id]))[0];
};
const entries = async (id: string) => {
  await asOwner(db);
  return q("select * from public.student_issue_entries where issue_id = $1 and removed_at is null order by id", [id]);
};
const SET = "select public.student_issue_set($1, $2, $3, $4) as r";
const set = async (who: Actor, id: string, field: string, from: string | null, to: string | null) => {
  await as(who);
  return (await q(SET, [id, field, from, to]))[0].r;
};
const trySet = async (who: Actor, id: string, field: string, from: string | null, to: string | null) => {
  await as(who);
  return outcome(db, SET, [id, field, from, to]);
};
const num = (ticket: string) => Number(ticket.split("-")[1]);

const SHEET = [
  { ref: "27MRISS-00101", solved: true, category: "Missing Tute", kind: "tute", extra: { "Last Action Taken": "sent by post", Notes: "paid twice", "Waybill Number": "EX990001" } },
  { ref: "27MRISS-00148", solved: false, category: "returned", kind: "post", extra: {} },
  { ref: "28MRISS-00104", solved: false, category: "Tute Dispatch", kind: "post", extra: {} },
];

beforeAll(async () => {
  db = await session();
  other = await session();
  owner = await person({ mainAdmin: true, name: "Owner Example" });
  kasun = await person({ name: "Kasun Example" });
  nimali = await person({ name: "Nimali Example" });
  outsider = await person({ pageAccess: { post: "edit" } });
  await as(owner);
  await q("select public.student_issues_member_save($1)", [kasun.id]);
  await q("select public.student_issues_member_save($1)", [nimali.id]);

  // The rows as they were before this migration: no number, no status.
  await asOwner(db);
  await q("alter table public.student_issues disable trigger student_issue_before");
  await q("alter table public.student_issues alter column ticket drop not null");
  await q("truncate public.student_issue_counters");
  for (const s of SHEET)
    await q(
      `insert into public.student_issues (exam_year, student_name, kind, details, state, sheet_ref, sheet)
       values ($1, 'Old Row', $2, 'from the sheet', $3, $4, $5)`,
      [2000 + Number(s.ref.slice(0, 2)), s.kind, s.solved ? "solved" : "open", s.ref, { Category: s.category, ...s.extra }],
    );
  await q("insert into public.student_issues (exam_year, student_name, kind, details) values (2027, 'Added On The Page', 'lms', 'no number yet')");
  await q("alter table public.student_issues enable trigger student_issue_before");
  const sql = readFileSync(MIGRATION, "utf8");
  await db.query(sql);
  await db.query(sql);
});
afterAll(async () => {
  await asOwner(db);
  await db.query("delete from public.student_issues");
  await db.query("truncate public.student_issue_counters");
  await db.end();
  await other.end();
});

test("the rows already there keep their number, status, waybill, note and category", async () => {
  await asOwner(db);
  const rows = await q("select sheet_ref, ticket, status, kind, waybill, last_note, last_step from public.student_issues where student_name = 'Old Row' order by sheet_ref");
  expect(rows).toEqual([
    { sheet_ref: "27MRISS-00101", ticket: "27MRISS-00101", status: "resolved", kind: "tute", waybill: "EX990001", last_note: "paid twice", last_step: { kind: "sheet", body: "sent by post" } },
    { sheet_ref: "27MRISS-00148", ticket: "27MRISS-00148", status: "pending", kind: "returned", waybill: null, last_note: null, last_step: null },
    { sheet_ref: "28MRISS-00104", ticket: "28MRISS-00104", status: "pending", kind: "post", waybill: null, last_note: null, last_step: null },
  ]);
  expect((await q("select ticket from public.student_issues where student_name = 'Added On The Page'"))[0].ticket).toBe("27MRISS-00149");
});

describe("ticket numbers", () => {
  test("go on from the sheet, one series for each exam year", async () => {
    expect((await add(kasun)).ticket).toBe("27MRISS-00150");
    expect((await add(nimali, { year: 2028 })).ticket).toBe("28MRISS-00105");
    expect((await add(kasun, { year: 2029 })).ticket).toBe("29MRISS-00101");
    expect((await add(owner)).ticket).toBe("27MRISS-00151");
  });

  test("two people adding at the same moment get two numbers", async () => {
    await actAs(db, kasun);
    await actAs(other, nimali);
    const both = await Promise.all(
      Array.from({ length: 10 }, (_, i) => (i % 2 ? db : other).query(NEW, [randomUUID(), 2027, "Busy Student", "", "", "lms", null])),
    );
    const got = both.map((r) => num(r.rows[0].ticket)).sort((a, b) => a - b);
    expect(new Set(got).size).toBe(10);
    expect(got.at(-1)! - got[0]).toBe(9);
  });

  test("the same issue sent twice keeps its number and uses no other", async () => {
    const id = randomUUID();
    const first = await add(kasun, { id });
    expect((await add(kasun, { id })).ticket).toBe(first.ticket);
    expect(num((await add(kasun)).ticket)).toBe(num(first.ticket) + 1);
  });

  test("a number never changes and is not used again after a removal", async () => {
    const { id, ticket } = await add(kasun);
    await as(kasun);
    await q("select public.student_issue_edit($1, 'New Name', '', 2028, 'lms', 'cannot log in', '{}')", [id]);
    await q("select public.student_issue_remove($1)", [id]);
    expect((await row(id)).ticket).toBe(ticket);
    expect(num((await add(kasun)).ticket)).toBe(num(ticket) + 1);
  });

  test("a new issue needs an exam year, and only the team adds one", async () => {
    await as(kasun);
    expect(await outcome(db, NEW, [randomUUID(), null, "Student", "", "", "lms", null])).toBe("22023");
    await as(outsider);
    expect(await outcome(db, NEW, [randomUUID(), 2027, "Student", "", "", "lms", null])).toBe("42501");
    for (const sql of ["select public.student_issue_next_ticket(2027)", "select last from public.student_issue_counters", "select public.student_issue_newest(gen_random_uuid())"])
      for (const who of [kasun, owner]) {
        await as(who);
        expect(await outcome(db, sql)).toBe("42501");
      }
  });
});

describe("changing a cell", () => {
  test("everybody on the list moves any issue through the four statuses, and each step is kept", async () => {
    const { id } = await add(kasun, { for: kasun.id });
    expect(await set(nimali, id, "status", "pending", "in_progress")).toEqual({ saved: true, value: "in_progress" });
    expect(await set(owner, id, "status", "in_progress", "blocked")).toEqual({ saved: true, value: "blocked" });
    expect(await set(nimali, id, "status", "blocked", "resolved")).toEqual({ saved: true, value: "resolved" });
    expect(await row(id)).toMatchObject({ status: "resolved", state: "solved", solved_by: nimali.id, holder: kasun.id });
    expect((await entries(id)).slice(1).map((e) => [e.kind, e.author_name, e.old_value, e.new_value])).toEqual([
      ["set", "Nimali Example", "pending", "in_progress"],
      ["set", "Owner Example", "in_progress", "blocked"],
      ["solved", "Nimali Example", "blocked", "resolved"],
    ]);
    expect(await set(kasun, id, "status", "resolved", "pending")).toMatchObject({ saved: true });
    expect(await row(id)).toMatchObject({ status: "pending", state: "open", solved_by: null, solved_at: null });
    expect((await row(id)).last_step).toMatchObject({ kind: "reopened", by: "Kasun Example", new: "pending" });
  });

  test("starting or finishing an issue nobody has puts my name on it", async () => {
    const { id } = await add(kasun);
    await set(nimali, id, "status", "pending", "blocked");
    expect((await row(id)).holder).toBeNull();
    await set(nimali, id, "status", "blocked", "in_progress");
    expect((await row(id)).holder).toBe(nimali.id);
  });

  test("when two people change the same cell, the second hears what is there now", async () => {
    const { id } = await add(kasun);
    await actAs(db, kasun);
    await actAs(other, nimali);
    const [a, b] = await Promise.all([db.query(SET, [id, "status", "pending", "resolved"]), other.query(SET, [id, "status", "pending", "blocked"])]);
    const answers = [a.rows[0].r, b.rows[0].r];
    expect(answers.filter((r) => r.saved)).toHaveLength(1);
    const lost = answers.find((r) => !r.saved);
    expect(lost.value).toBe((await row(id)).status);
    expect(lost.by).toMatch(/Example$/);
    // Asking for what is already there is fine.
    expect(await set(kasun, id, "status", "pending", (await row(id)).status)).toMatchObject({ saved: true });
  });

  test("anybody gives an issue to anybody on the list, who is told the number", async () => {
    const { id, ticket } = await add(kasun, { for: kasun.id });
    await set(nimali, id, "holder", kasun.id, nimali.id);
    expect((await entries(id)).at(-1)).toMatchObject({ kind: "took", author: nimali.id });
    await set(nimali, id, "holder", nimali.id, kasun.id);
    await asOwner(db);
    expect(await q("select title from public.notifications where user_id = $1 and link like $2 and title like $3", [kasun.id, `%${id}`, `%${ticket}`])).toHaveLength(1);
    expect(await trySet(kasun, id, "holder", kasun.id, outsider.id)).toBe("22023");
    await set(kasun, id, "holder", kasun.id, null);
    expect(await row(id)).toMatchObject({ holder: null, held_at: null });
  });

  test("waybill, category and student ID keep what was there before", async () => {
    const { id } = await add(kasun);
    await set(nimali, id, "waybill", null, "EX990002");
    await set(kasun, id, "waybill", "EX990002", "EX990003");
    await set(kasun, id, "kind", "payment", "returned");
    await set(nimali, id, "student_no", null, "990001");
    expect(await row(id)).toMatchObject({ waybill: "EX990003", kind: "returned", student_no: "990001" });
    expect((await entries(id)).filter((e) => e.field === "waybill").map((e) => [e.old_value, e.new_value])).toEqual([[null, "EX990002"], ["EX990002", "EX990003"]]);
    for (const [field, from, bad] of [["student_no", "990001", "abc"], ["kind", "returned", "magic"], ["status", "pending", "done"], ["details", null, "x"], ["waybill", "EX990003", "x".repeat(41)]])
      expect(await trySet(kasun, id, field!, from, bad!)).toBe("22023");
  });

  test("anybody adds a missing number, only the person who wrote it changes it", async () => {
    const { id } = await add(kasun);
    expect(await trySet(nimali, id, "phone", null, "94770990001")).toBe("ok");
    expect(await trySet(nimali, id, "phone", "94770990001", "94770990002")).toBe("42501");
    expect(await trySet(owner, id, "phone", "94770990001", "94770990002")).toBe("42501");
    expect(await trySet(kasun, id, "phone", "94770990001", "94770990002")).toBe("ok");
  });

  test("people outside the list change nothing, nor a member without the two-step code", async () => {
    const { id } = await add(kasun);
    for (const who of [outsider, { kind: "user", id: kasun.id, aal: "aal1" } as Actor, { kind: "anon" } as Actor])
      expect(await trySet(who, id, "status", "pending", "resolved")).toBe("42501");
  });

  test("undo puts the cell back, and only my own last step", async () => {
    const { id } = await add(kasun);
    await set(nimali, id, "waybill", null, "EX990004");
    await set(nimali, id, "status", "pending", "resolved");
    await as(kasun);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(0);
    await as(nimali);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(1);
    expect(await row(id)).toMatchObject({ status: "pending", state: "open", holder: null, solved_by: null, waybill: "EX990004" });
    expect((await row(id)).last_step).toMatchObject({ field: "waybill", new: "EX990004" });
  });

  test("the row shows the newest note, and the one before it when the writer removes it", async () => {
    const { id } = await add(kasun);
    for (const [who, text] of [[kasun, "Called once"], [nimali, "Called twice"]] as const) {
      await as(who);
      await q("select public.student_issue_note($1, $2, $3)", [id, text, randomUUID()]);
    }
    expect(await row(id)).toMatchObject({ last_note: "Called twice", last_note_by: "Nimali Example" });
    const last = (await entries(id)).at(-1);
    await as(nimali);
    await q("select public.student_issue_entry_edit($1, '')", [last.id]);
    expect(await row(id)).toMatchObject({ last_note: "Called once", last_note_by: "Kasun Example" });
  });
});

describe("one student, many issues, one student ID", () => {
  test("the ID is offered only when the name and year fit one student, and links their issues", async () => {
    await asOwner(db);
    await q(`insert into public.mark_students (student_no, full_name, exam_year) values
      ('998701', 'Only One Student', 2027), ('998702', 'Shared Name Student', 2027), ('998703', 'Shared Name Student', 2027)`);
    const one = await add(kasun, { name: "only one student" });
    const otherYear = await add(kasun, { name: "Only One Student", year: 2028 });
    const shared = await add(kasun, { name: "Shared Name Student" });
    await as(kasun);
    const guesses = (await q("select public.student_issues_setup() as s"))[0].s.guesses;
    expect(guesses[one.id]).toBe("998701");
    expect(guesses[otherYear.id]).toBeUndefined();
    expect(guesses[shared.id]).toBeUndefined();

    expect(await set(kasun, one.id, "student_no", null, "998701")).toEqual({ saved: true, value: "998701", student: "Only One Student" });
    const second = await add(nimali, { name: "O. O. Student", no: "998701", kind: "lms" });
    await as(kasun);
    const about = (await q("select public.student_issue_about($1) as a", [one.id]))[0].a;
    expect(about.others).toEqual([expect.objectContaining({ ticket: second.ticket, status: "pending", kind: "lms" })]);
  });

  test("search finds an issue by its ticket, in any case, by the end of the number, and by student ID", async () => {
    const { id, ticket } = await add(kasun, { no: "990201", name: "Search Me" });
    for (const text of [ticket, ticket.toLowerCase(), ticket.split("-")[1], "990201", "search me"]) {
      await as(nimali);
      const found = (await q("select public.student_issues_find($1) as r", [text]))[0].r.issues.map((i: { id: string }) => i.id);
      expect(found).toContain(id);
    }
  });
});

describe("the Excel sheet again", () => {
  const line = (ref: string, more: Record<string, unknown> = {}) => ({
    ref, year: 2027, name: "Sheet Student", phone: null, kind: "tute", details: "networking", tutes: [], reported_on: "2026-12-20",
    solved: false, person: "", waybill: "", status: "pending", sheet: { Category: "Missing Tute" }, ...more,
  });
  const bring = async (rows: unknown[]) => {
    await as(owner);
    return (await q("select public.student_issues_import($1, '{}') as r", [JSON.stringify(rows)]))[0].r;
  };

  test("keeps the sheet's own numbers, and new issues go on after the highest", async () => {
    expect(await bring([line("30MRISS-00120", { year: 2030 }), line("30MRISS-00118", { year: 2030, status: "blocked" })])).toMatchObject({ added: 2, renumbered: [] });
    expect((await add(kasun, { year: 2030 })).ticket).toBe("30MRISS-00121");
    await asOwner(db);
    expect((await q("select status from public.student_issues where ticket = '30MRISS-00118'"))[0].status).toBe("blocked");
  });

  test("a number given here already is not used twice, and nothing is lost", async () => {
    const mine = await add(kasun, { year: 2030 });
    const rows = [line(mine.ticket, { year: 2030 }), line("no number in the sheet", { year: 2030 })];
    const got = await bring(rows);
    expect(got).toMatchObject({ added: 2, renumbered: [{ ref: mine.ticket, ticket: "30MRISS-00123" }, { ref: "no number in the sheet", ticket: "30MRISS-00124" }] });
    expect(await bring(rows)).toEqual({ added: 0, updated: 0, same: 2, renumbered: [] });
    // Bringing the file in again used no numbers.
    expect((await add(kasun, { year: 2030 })).ticket).toBe("30MRISS-00125");
  });

  test("a newer status in the sheet comes in while nobody touched the issue here", async () => {
    await bring([line("30MRISS-00200", { year: 2030 }), line("30MRISS-00201", { year: 2030 })]);
    await asOwner(db);
    const touched = (await q("select id from public.student_issues where ticket = '30MRISS-00201'"))[0].id;
    await set(kasun, touched, "status", "pending", "in_progress");
    const newer = [line("30MRISS-00200", { year: 2030, solved: true, status: "resolved", waybill: "EX990005" }), line("30MRISS-00201", { year: 2030, solved: true, status: "resolved" })];
    expect(await bring(newer)).toMatchObject({ added: 0, updated: 1, same: 1 });
    expect((await row(touched)).status).toBe("in_progress");
    await asOwner(db);
    expect((await q("select status, state, waybill from public.student_issues where ticket = '30MRISS-00200'"))[0]).toEqual({ status: "resolved", state: "solved", waybill: "EX990005" });
  });
});
