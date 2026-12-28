// Student issues: who can open the page, one person per issue, everybody's own words stay theirs, and the Excel import.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATIONS = ["20270221000131_student_issues", "20270222000132_student_issue_tickets"].map((m) => `supabase/migrations/${m}.sql`);
type Person = Actor & { id: string };

let db: pg.Client;
let other: pg.Client;
let owner: Person;
let kasun: Person;
let nimali: Person;
let outsider: Person;
let admin: Person;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal2",
});
let nextPhone = 94770990001;
const add = async (who: Actor, more: { name?: string; phone?: string; kind?: string; tutes?: string[]; for?: string; id?: string } = {}) => {
  await as(who);
  const id = more.id ?? randomUUID();
  await q("select public.student_issue_add($1, $2, $3, '', 2027, $4, 'words of the student', $5, $6)", [
    id,
    more.name ?? "Student Example",
    more.phone ?? String(nextPhone++),
    more.kind ?? "tute",
    more.tutes ?? [],
    more.for ?? null,
  ]);
  return id;
};
const issue = async (id: string) => {
  await asOwner(db);
  return (await q("select * from public.student_issues where id = $1", [id]))[0];
};
const entries = async (id: string) => {
  await asOwner(db);
  return q("select * from public.student_issue_entries where issue_id = $1 and removed_at is null order by id", [id]);
};
const tryAs = async (who: Actor, sql: string, params: unknown[] = []) => {
  await as(who);
  return outcome(db, sql, params);
};
const solve = async (who: Actor, ids: string[], tutes: string[] | null = null, body = "Sent by post") => {
  await as(who);
  return (await q("select * from public.student_issue_solve($1, $2, $3, null)", [ids, tutes, body])).map((r) => r.outcome);
};

beforeAll(async () => {
  db = await session();
  other = await session();
  owner = await person({ mainAdmin: true, name: "Owner Example" });
  kasun = await person({ name: "Kasun Example" });
  nimali = await person({ name: "Nimali Example" });
  outsider = await person({ pageAccess: { post: "edit", fee_reminders: "edit" } });
  admin = await person({ admin: true });
  await as(owner);
  await q("select public.student_issues_member_save($1, 'whatsapp')", [kasun.id]);
  await q("select public.student_issues_member_save($1, 'lms')", [nimali.id]);
});
afterAll(async () => {
  await asOwner(db);
  await db.query("delete from public.student_issues");
  await db.end();
  await other.end();
});

test("the migrations run twice, in order", async () => {
  await asOwner(db);
  for (const file of [...MIGRATIONS, ...MIGRATIONS]) await db.query(readFileSync(file, "utf8"));
});

describe("who can open it", () => {
  test("the owner and the people on the list, nobody else", async () => {
    const id = await add(kasun);
    for (const who of [owner, kasun, nimali]) {
      await as(who);
      expect(await q("select id from public.student_issues where id = $1", [id])).toHaveLength(1);
      expect((await q("select public.student_issues_setup() as s"))[0].s.team.length).toBeGreaterThanOrEqual(3);
    }
    for (const who of [outsider, admin, { kind: "user", id: kasun.id, aal: "aal1" } as Actor]) {
      await as(who);
      expect(await q("select id from public.student_issues")).toHaveLength(0);
      expect(await q("select id from public.student_issue_entries")).toHaveLength(0);
      for (const call of [
        "select public.student_issues_setup()",
        "select public.student_issues_find('student')",
        `select public.student_issue_about('${id}')`,
        `select public.student_issue_take('${id}')`,
        `select public.student_issue_note('${id}', 'hello', null)`,
        `select * from public.student_issue_solve(array['${id}']::uuid[])`,
      ])
        expect(await outcome(db, call)).toBe("42501");
    }
    expect(await tryAs({ kind: "anon" }, "select id from public.student_issues")).toBe("42501");
    expect(await tryAs({ kind: "anon" }, "select public.student_issues_find('student')")).toBe("42501");
  });

  test("the menu knows a member before the two-step code, the data does not open", async () => {
    await as({ kind: "user", id: kasun.id, aal: "aal1" });
    expect((await q("select public.student_issues_listed() as l"))[0].l).toBe(true);
    expect((await q("select public.student_issues_role() as r"))[0].r).toBeNull();
    await as(outsider);
    expect((await q("select public.student_issues_listed() as l"))[0].l).toBe(false);
  });

  test("only the owner changes the team or brings the sheet in", async () => {
    for (const who of [kasun, outsider, admin]) {
      expect(await tryAs(who, "select public.student_issues_member_save($1)", [outsider.id])).toBe("42501");
      expect(await tryAs(who, "select public.student_issues_member_remove($1)", [nimali.id])).toBe("42501");
      expect(await tryAs(who, "select * from public.student_issues_candidates()")).toBe("42501");
      expect(await tryAs(who, "select public.student_issues_import('[]')")).toBe("42501");
    }
  });

  test("nobody writes to the tables directly, the owner included", async () => {
    const id = await add(kasun);
    for (const who of [owner, kasun]) {
      expect(await tryAs(who, "update public.student_issues set details = 'x' where id = $1", [id])).toBe("42501");
      expect(await tryAs(who, "delete from public.student_issues where id = $1", [id])).toBe("42501");
      expect(await tryAs(who, "update public.student_issue_entries set body = 'x' where issue_id = $1", [id])).toBe("42501");
      expect(await tryAs(who, "delete from public.student_issue_entries where issue_id = $1", [id])).toBe("42501");
      expect(await tryAs(who, "insert into public.student_issue_members (user_id) values ($1)", [outsider.id])).toBe("42501");
      expect(await tryAs(who, "select public.student_issue_log($1, 'solved', null)", [id])).toBe("42501");
    }
  });

  test("a removed person is out at once, their open issues wait for anyone and their words stay", async () => {
    const leaver = await person({ name: "Leaver Example" });
    await as(owner);
    await q("select public.student_issues_member_save($1)", [leaver.id]);
    const id = await add(kasun);
    await as(leaver);
    await q("select public.student_issue_take($1)", [id]);
    await q("select public.student_issue_note($1, 'I asked the student', null)", [id]);
    await as(owner);
    expect((await q("select public.student_issues_member_remove($1) as n", [leaver.id]))[0].n).toBe(1);
    expect(await tryAs(leaver, "select public.student_issue_take($1)", [id])).toBe("42501");
    expect((await issue(id)).holder).toBeNull();
    expect((await entries(id)).find((e) => e.kind === "note")).toMatchObject({ author_name: "Leaver Example", body: "I asked the student" });
  });
});

describe("one person per issue", () => {
  test("two people take it at the same moment, one gets it and both see who", async () => {
    const id = await add(kasun);
    await actAs(db, kasun);
    await actAs(other, nimali);
    const both = await Promise.all([db, other].map((c) => c.query("select public.student_issue_take($1) as who", [id])));
    const [a, b] = both.map((r) => r.rows[0].who);
    expect(a).toBe(b);
    expect([kasun.id, nimali.id]).toContain(a);
    expect((await entries(id)).filter((e) => e.kind === "took")).toHaveLength(1);
  });

  test("an issue someone has cannot be solved, passed or put off by another member", async () => {
    const id = await add(kasun, { for: nimali.id });
    expect(await solve(kasun, [id])).toEqual(["taken"]);
    expect(await solve(owner, [id])).toEqual(["taken"]);
    expect(await tryAs(kasun, "select public.student_issue_pass($1, $2)", [id, kasun.id])).toBe("42501");
    expect(await tryAs(kasun, "select public.student_issue_pass($1, null)", [id])).toBe("42501");
    expect(await tryAs(kasun, "select public.student_issue_later($1, public.colombo_today() + 2)", [id])).toBe("42501");
    expect((await issue(id)).holder).toBe(nimali.id);
    // The owner can hand it over, which is written down under the owner's name.
    expect(await tryAs(owner, "select public.student_issue_pass($1, $2)", [id, kasun.id])).toBe("ok");
    expect((await entries(id)).at(-1)).toMatchObject({ kind: "passed", author: owner.id, to_user: kasun.id });
    expect(await solve(kasun, [id])).toEqual(["solved"]);
  });

  test("the person who gets an issue is told, and nobody outside the team can be given one", async () => {
    const id = await add(kasun, { for: nimali.id });
    await asOwner(db);
    expect(await q("select link from public.notifications where user_id = $1 and kind = 'issue.passed' and link like $2", [nimali.id, `%${id}`])).toHaveLength(1);
    expect(await tryAs(kasun, "select public.student_issue_pass($1, $2)", [await add(kasun), outsider.id])).toBe("22023");
  });

  test("a solved issue is not solved twice", async () => {
    const id = await add(kasun);
    expect(await solve(kasun, [id])).toEqual(["solved"]);
    expect(await solve(nimali, [id])).toEqual(["already"]);
    expect(await issue(id)).toMatchObject({ state: "solved", solved_by: kasun.id });
  });

  test("the same issue sent twice is saved once", async () => {
    const id = randomUUID();
    await add(kasun, { id });
    await add(kasun, { id });
    expect((await entries(id)).filter((e) => e.kind === "recorded")).toHaveLength(1);
    await as(nimali);
    expect(await outcome(db, "select public.student_issue_add($1, 'Other', null, '', 2027, 'lms', '', '{}')", [id])).toBe("22023");
  });

  test("a note sent twice is saved once", async () => {
    const id = await add(kasun);
    const request = randomUUID();
    await as(nimali);
    await q("select public.student_issue_note($1, 'Called, no answer', $2)", [id, request]);
    await q("select public.student_issue_note($1, 'Called, no answer', $2)", [id, request]);
    expect((await entries(id)).filter((e) => e.kind === "note")).toHaveLength(1);
  });
});

describe("everybody's own entries", () => {
  test("only the writer changes or removes a note or an answer, not even the owner", async () => {
    const id = await add(kasun);
    await as(kasun);
    await q("select public.student_issue_note($1, 'Asked for the slip', null)", [id]);
    await solve(kasun, [id], null, "Access given");
    const [note, answer] = (await entries(id)).filter((e) => e.kind === "note" || e.kind === "solved");
    for (const who of [nimali, owner])
      for (const e of [note, answer]) expect(await tryAs(who, "select public.student_issue_entry_edit($1, 'changed')", [e.id])).toBe("42501");
    expect(await tryAs(kasun, "select public.student_issue_entry_edit($1, 'Asked for the bank slip')", [note.id])).toBe("ok");
    expect((await entries(id)).find((e) => e.id === note.id)).toMatchObject({ body: "Asked for the bank slip" });
    expect(await tryAs(kasun, "select public.student_issue_entry_edit($1, '')", [note.id])).toBe("ok");
    expect((await entries(id)).some((e) => e.id === note.id)).toBe(false);
  });

  test("steps like taking and passing cannot be rewritten by anyone", async () => {
    const id = await add(kasun, { for: kasun.id });
    const recorded = (await entries(id))[0];
    expect(await tryAs(kasun, "select public.student_issue_entry_edit($1, 'x')", [recorded.id])).toBe("42501");
  });

  test("only the recorder corrects an issue", async () => {
    const id = await add(kasun);
    const edit = "select public.student_issue_edit($1, 'New Name', '94770990999', 2028, 'lms', 'cannot log in', '{}')";
    expect(await tryAs(nimali, edit, [id])).toBe("42501");
    expect(await tryAs(owner, edit, [id])).toBe("42501");
    expect(await tryAs(kasun, edit, [id])).toBe("ok");
    expect(await issue(id)).toMatchObject({ student_name: "New Name", kind: "lms", exam_year: 2028 });
    expect((await entries(id)).at(-1)).toMatchObject({ kind: "changed", author: kasun.id });
  });

  test("a mistake can be removed by its recorder only while nobody else worked on it, and by the owner", async () => {
    const mine = await add(kasun);
    expect(await tryAs(nimali, "select public.student_issue_remove($1)", [mine])).toBe("42501");
    expect(await tryAs(kasun, "select public.student_issue_remove($1)", [mine])).toBe("ok");
    const shared = await add(kasun);
    await as(nimali);
    await q("select public.student_issue_note($1, 'I know this student', null)", [shared]);
    expect(await tryAs(kasun, "select public.student_issue_remove($1)", [shared])).toBe("42501");
    expect(await tryAs(owner, "select public.student_issue_remove($1)", [shared])).toBe("ok");
    // Nothing is deleted.
    expect((await entries(shared)).length).toBeGreaterThan(2);
  });
});

describe("missing tutes, solving together and undo", () => {
  test("an issue with two tutes stays open until both are sent", async () => {
    const one = await add(kasun, { tutes: ["Networking"] });
    const two = await add(kasun, { tutes: ["networking ", "Number System"] });
    const held = await add(kasun, { tutes: ["Networking"], for: nimali.id });
    const ids = [one, two, held];
    await as(kasun);
    const rows = await q("select * from public.student_issue_solve($1, array['Networking'], 'Sent by post', '')", [ids]);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.outcome]))).toEqual({ [one]: "solved", [two]: "part", [held]: "taken" });
    expect(await issue(two)).toMatchObject({ state: "open", tutes: ["networking", "Number System"], tutes_done: ["networking"] });
    expect(await solve(kasun, [two], ["Networking"])).toEqual(["nothing"]);
    expect(await solve(kasun, [two], ["Number system"])).toEqual(["solved"]);
  });

  test("undo puts back my own last step, and only that", async () => {
    const id = await add(kasun, { tutes: ["HTML"] });
    await solve(kasun, [id]);
    await as(nimali);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(0);
    await as(kasun);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(1);
    expect(await issue(id)).toMatchObject({ state: "open", holder: null, solved_by: null, solved_at: null, tutes_done: [] });
    // The next undo takes back the recording itself.
    await as(kasun);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(1);
    expect((await issue(id)).removed_at).not.toBeNull();
  });

  test("undo does nothing once somebody else did something, or after ten minutes", async () => {
    const id = await add(kasun);
    await solve(kasun, [id]);
    await as(nimali);
    await q("select public.student_issue_reopen($1, 'The student says it did not come')", [id]);
    await as(kasun);
    expect((await q("select public.student_issues_undo($1) as n", [[id]]))[0].n).toBe(0);
    const late = await add(kasun);
    await solve(kasun, [late]);
    await asOwner(db);
    await q("update public.student_issue_entries set at = now() - interval '11 minutes' where issue_id = $1", [late]);
    await as(kasun);
    expect((await q("select public.student_issues_undo($1) as n", [[late]]))[0].n).toBe(0);
  });

  test("a student who comes back waits for anyone, and the first answer stays", async () => {
    const id = await add(kasun);
    await solve(kasun, [id], null, "Given in class");
    expect(await tryAs(nimali, "select public.student_issue_reopen($1, '')", [id])).toBe("22023");
    expect(await tryAs(nimali, "select public.student_issue_reopen($1, 'Wrong tute came')", [id])).toBe("ok");
    expect(await issue(id)).toMatchObject({ state: "open", holder: null, solved_at: null });
    expect((await entries(id)).map((e) => e.kind)).toEqual(["recorded", "solved", "reopened"]);
  });

  test("later takes the issue off today and brings it back on a day", async () => {
    const id = await add(kasun);
    expect(await tryAs(kasun, "select public.student_issue_later($1, public.colombo_today())", [id])).toBe("22023");
    expect(await tryAs(kasun, "select public.student_issue_later($1, public.colombo_today() + 3, 'Waiting for the slip')", [id])).toBe("ok");
    expect((await issue(id)).holder).toBe(kasun.id);
    expect((await issue(id)).later_until).not.toBeNull();
    expect(await tryAs(kasun, "select public.student_issue_later($1, null)", [id])).toBe("ok");
    expect((await issue(id)).later_until).toBeNull();
  });
});

describe("the student records we already have", () => {
  const phone = "94770990777";
  beforeAll(async () => {
    await asOwner(db);
    const batch = (await q("insert into public.batches (name) values ('2027 A/L Issues test') returning id"))[0].id;
    const cls = (await q("insert into public.fee_classes (batch_id, name) values ($1, 'Issues Revision') returning id", [batch]))[0].id;
    for (const month of ["2026-11-01", "2026-12-01"])
      await q(
        `insert into public.fee_month_students (class_id, month, student_key, full_name, whatsapp_norm, raw_whatsapp)
         values ($1, $2, 'issues-test', 'Findable Student', $3, $3)`,
        [cls, month, phone],
      );
    await q("insert into public.mark_students (student_no, full_name, exam_year) values ('990777', 'Findable Student', 2027)");
  });

  test.each(["findable stu", "0770990777", "+94 77 099 0777", "770990777", "990777"])("%s finds the one student", async (text) => {
    await as(kasun);
    const { r } = (await q("select public.student_issues_find($1) as r", [text]))[0];
    expect(r.students).toEqual([
      expect.objectContaining({ name: "Findable Student", phone, year: 2027, student_no: "990777" }),
    ]);
  });

  test("wildcards in the search are plain text", async () => {
    await as(kasun);
    expect((await q("select public.student_issues_find('%%%') as r"))[0].r.students).toEqual([]);
  });

  test("an open issue of the same student comes up, so it is not recorded twice", async () => {
    const id = await add(kasun, { name: "Findable Student", phone });
    await as(nimali);
    const { r } = (await q("select public.student_issues_find('0770990777') as r"))[0];
    expect(r.issues.map((i: { id: string }) => i.id)).toEqual([id]);
    expect(r.issues[0].sheet).toBeUndefined();
    const about = (await q("select public.student_issue_about($1) as a", [id]))[0].a;
    expect(about.paid).toEqual([{ class: "Issues Revision", months: ["2026-11-01", "2026-12-01"] }]);
    expect(about.others).toEqual([]);
  });

  test("a student who is not in the system can still be recorded, without a number", async () => {
    await as(kasun);
    const id = randomUUID();
    await q("select public.student_issue_add($1, 'Not In The System', '', '', null, 'other', 'asks about classes', '{}')", [id]);
    expect(await issue(id)).toMatchObject({ phone: null, exam_year: null });
    await as(kasun);
    expect((await q("select public.student_issue_about($1) as a", [id]))[0].a.paid).toEqual([]);
  });
});

describe("the Excel sheet", () => {
  const row = (ref: string, more: Record<string, unknown> = {}) => ({
    ref,
    year: 2027,
    name: "Sheet Student",
    phone: "94770990555",
    kind: "tute",
    details: "networking 1,2",
    tutes: ["Networking"],
    reported_on: "2026-11-14",
    solved: false,
    person: "Kasun",
    waybill: "",
    sheet: { Category: "Missing Tute" },
    ...more,
  });
  const bring = async (rows: unknown[], people: Record<string, string> = { Kasun: kasun.id }) => {
    await as(owner);
    return (await q("select public.student_issues_import($1, $2) as r", [JSON.stringify(rows), JSON.stringify(people)]))[0].r;
  };
  const byRef = async (ref: string) => {
    await asOwner(db);
    return (await q("select * from public.student_issues where sheet_ref = $1", [ref]))[0];
  };

  test("runs twice without doubling, and keeps the original cells", async () => {
    const rows = [row("T-1"), row("T-2", { solved: true, waybill: "D990001" }), row("T-3", { person: "" })];
    expect(await bring(rows)).toMatchObject({ added: 3, updated: 0, same: 0 });
    expect(await bring(rows)).toMatchObject({ added: 0, updated: 0, same: 3 });
    expect(await byRef("T-1")).toMatchObject({ state: "open", holder: kasun.id, sheet: { Category: "Missing Tute" } });
    expect(await byRef("T-3")).toMatchObject({ state: "open", holder: null });
    const solved = await byRef("T-2");
    expect(solved).toMatchObject({ state: "solved", solved_by: kasun.id, solved_at: null });
    expect((await entries(solved.id)).at(-1)).toMatchObject({ kind: "solved", author_name: "Kasun", at: null, from_sheet: true, waybill: "D990001" });
  });

  test("a newer copy closes what was solved in the sheet, unless somebody touched it here", async () => {
    await bring([row("T-4"), row("T-5")]);
    await as(nimali);
    const touched = (await q("select id from public.student_issues where sheet_ref = 'T-5'"))[0].id;
    await q("select public.student_issue_note($1, 'Still asking', null)", [touched]);
    expect(await bring([row("T-4", { solved: true }), row("T-5", { solved: true })])).toMatchObject({ added: 0, updated: 1, same: 1 });
    expect((await byRef("T-4")).state).toBe("solved");
    expect((await byRef("T-5")).state).toBe("open");
  });

  test("people added after the first import get their open issues the next time", async () => {
    await bring([row("T-6")], {});
    expect((await byRef("T-6")).holder).toBeNull();
    expect(await bring([row("T-6")])).toMatchObject({ added: 0, updated: 1, same: 0 });
    expect((await byRef("T-6")).holder).toBe(kasun.id);
  });

  test("a member cannot rewrite what the sheet says, the owner can correct a wrong number", async () => {
    const { id } = await byRef("T-6");
    const edit = "select public.student_issue_edit($1, 'Sheet Student', '94770990556', 2027, 'tute', 'networking 1,2', array['Networking'])";
    expect(await tryAs(kasun, edit, [id])).toBe("42501");
    expect(await tryAs(owner, edit, [id])).toBe("ok");
  });
});

test("the live channel is open to the team only", async () => {
  const ok = async (who: Actor, topic: string) => {
    await as(who);
    return (await q("select public.student_issues_topic_ok($1) as ok", [topic]))[0].ok;
  };
  expect(await ok(kasun, "student-issues")).toBe(true);
  expect(await ok(owner, "student-issues")).toBe(true);
  expect(await ok(outsider, "student-issues")).toBe(false);
  expect(await ok(kasun, "al-results:x")).toBe(false);
});
