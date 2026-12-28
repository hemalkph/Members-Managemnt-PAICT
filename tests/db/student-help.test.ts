// The student form: only our server can call it, one ticket for each problem, a secret link that shows one ticket,
// limits, stars that only a main admin sees, and photos only for the team.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

type Person = Actor & { id: string };
let db: pg.Client;
let other: pg.Client;
let owner: Person;
let kasun: Person;
let outsider: Person;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({ kind: "user", id: await createPerson(db, opts), aal: "aal2" });
/** Our own server, with the service key. */
const server = async (client = db) => {
  await asOwner(client);
  await client.query("set role service_role");
};
const SEND = "select public.student_help_send($1, $2, 2027, $3, $4, $5, $6, $7, $8, $9) as r";
type Report = { id?: string; sender?: string; name?: string; phone?: string; no?: string; kind?: string; words?: string; photo?: boolean; other?: boolean };
let numbers = 0;
const newPhone = () => `9477099${String(++numbers).padStart(4, "0")}`;
const values = (r: Report) => [r.id ?? randomUUID(), r.sender ?? "home", r.name ?? "Student Example", r.phone ?? newPhone(), r.no ?? "", r.kind ?? "tute", r.words ?? "one tute is missing", r.photo ?? false, r.other ?? false];
const send = async (r: Report = {}): Promise<{ ticket?: string; link?: string; have?: string; stop?: string }> => {
  await server();
  return (await q(SEND, values(r)))[0].r;
};
const ticket = async (link: string | undefined) => {
  await server();
  return (await q("select public.student_help_ticket($1) as r", [link]))[0].r;
};
const issue = async (link: string | undefined) => {
  await asOwner(db);
  return (await q("select * from public.student_issues where link = $1", [link]))[0];
};
const set = async (who: Actor, link: string | undefined, to: string) => {
  const i = await issue(link);
  await as(who);
  await q("select public.student_issue_set($1, 'status', $2, $3)", [i.id, i.status, to]);
};
const rate = async (link: string | undefined, stars: number) => {
  await server();
  return (await q("select public.student_help_rate($1, $2) as r", [link, stars]))[0].r;
};
const again = async (link: string | undefined, words: string) => {
  await server();
  return (await q("select public.student_help_again($1, $2) as r", [link, words]))[0].r;
};
const setup = async (who: Actor) => {
  await as(who);
  return (await q("select public.student_help_setup() as r"))[0].r;
};

beforeAll(async () => {
  db = await session();
  other = await session();
  owner = await person({ mainAdmin: true, name: "Owner Example" });
  kasun = await person({ name: "Kasun Example" });
  outsider = await person({ pageAccess: { post: "edit" } });
  await as(owner);
  await q("select public.student_issues_member_save($1)", [kasun.id]);
});
beforeEach(async () => {
  await asOwner(db);
  await q("delete from public.student_help_sent");
  await q("delete from public.student_help_blocked");
});
afterAll(async () => {
  await asOwner(db);
  await q("delete from public.student_issues");
  await q("truncate public.student_issue_counters");
  await q("delete from public.mark_students where student_no in ('998801', '998802')");
  await q("delete from storage.objects where bucket_id = 'issue-photos'");
  await db.end();
  await other.end();
});

test("a report becomes a pending row for anyone, marked as the student's, with its own link", async () => {
  const phone = newPhone();
  const sent = await send({ name: "  Kavindu   Example ", phone, no: "998800", kind: "payment", words: " paid but no access ", photo: true });
  expect(sent.ticket).toMatch(/^27MRISS-\d{5}$/);
  const i = await issue(sent.link);
  expect(i).toMatchObject({ student_name: "Kavindu Example", phone, student_no: "998800", kind: "payment", details: "paid but no access", status: "pending", holder: null, created_by: null, from_student: true, photo: true });
  expect(i.last_step).toMatchObject({ kind: "recorded", by: "Student" });
  expect((await send({ no: "" })).ticket).not.toBe(sent.ticket);
});

test("nobody but our server can call the student functions, signed in or not", async () => {
  const { link } = await send();
  for (const who of [{ kind: "anon" } as Actor, outsider, kasun, owner]) {
    await as(who);
    expect(await outcome(db, SEND, values({}))).toBe("42501");
    for (const sql of ["student_help_ticket($1)", "student_help_rate($1, 5)", "student_help_again($1, 'x')"])
      expect(await outcome(db, `select public.${sql}`, [link])).toBe("42501");
    expect(await outcome(db, "select public.student_help_open()")).toBe("42501");
    for (const table of ["student_help_settings", "student_help_sent", "student_issue_stars"])
      expect(await outcome(db, `select * from public.${table}`)).toBe("42501");
  }
});

describe("one problem, one ticket", () => {
  test("the same press twice gives the same ticket, and only to the same number", async () => {
    const r = { id: randomUUID(), phone: newPhone() };
    const first = await send(r);
    expect(await send(r)).toEqual(first);
    await server();
    expect(await outcome(db, SEND, values({ ...r, phone: newPhone() }))).toBe("22023");
  });

  test("a second report about the same thing shows the number they have, without its link", async () => {
    const phone = newPhone();
    const first = await send({ phone, name: "Dinuki Example" });
    expect(await send({ phone, name: "dinuki  example", words: "still nothing" })).toEqual({ have: first.ticket });
    // A different problem is a new ticket, but the very same words never are.
    expect(await send({ phone, name: "Dinuki Example", words: "another tute", other: true })).toHaveProperty("link");
    expect(await send({ phone, name: "Dinuki Example", words: "One tute is missing", other: true })).toEqual({ have: first.ticket });
    // Another category, a brother on the same phone, and a problem that comes back later are new.
    expect(await send({ phone, name: "Dinuki Example", kind: "lms" })).toHaveProperty("link");
    expect(await send({ phone, name: "Brother Example" })).toHaveProperty("link");
  });

  test("two presses at the same moment make one ticket", async () => {
    const phone = newPhone();
    await server();
    await server(other);
    const [a, b] = await Promise.all([db.query(SEND, values({ phone })), other.query(SEND, values({ phone }))]);
    const answers = [a.rows[0].r, b.rows[0].r];
    expect(answers.filter((r) => r.link)).toHaveLength(1);
    expect(answers.filter((r) => r.have)).toHaveLength(1);
  });
});

test("limits: five a day for a number, forty an hour for an address, and one switch closes it", async () => {
  const phone = newPhone();
  for (let n = 0; n < 5; n++) expect(await send({ phone, name: `Name ${n}` })).toHaveProperty("link");
  expect(await send({ phone, name: "Name six" })).toEqual({ stop: "many" });

  await asOwner(db);
  await q("insert into public.student_help_sent (sender, phone) select 'school', '94770000000' from generate_series(1, 40)");
  expect(await send({ sender: "school" })).toEqual({ stop: "many" });
  expect(await send({ sender: "elsewhere" })).toHaveProperty("link");
  await asOwner(db);
  await q("insert into public.student_help_sent (sender, phone) select 'net ' || n, '94770000000' from generate_series(1, 300) n");
  expect(await send({ sender: "elsewhere" })).toEqual({ stop: "busy" });
  await asOwner(db);
  await q("update public.student_help_sent set at = now() - interval '15 days' where true");
  expect(await send({ phone, name: "Next day" })).toHaveProperty("link");
  await asOwner(db);
  expect((await q("select count(*)::int as n from public.student_help_sent"))[0].n).toBe(1);

  await as(kasun);
  expect(await outcome(db, "select public.student_help_switch(false)")).toBe("42501");
  await as(owner);
  await q("select public.student_help_switch(false)");
  expect(await send()).toEqual({ stop: "closed" });
  expect((await setup(kasun)).open).toBe(false);
  await as(owner);
  await q("select public.student_help_switch(true)");
  expect(await send()).toHaveProperty("link");
});

describe("a flood of made-up reports", () => {
  const sender = async (who: Actor, id: string) => {
    await as(who);
    return (await q("select public.student_help_sender($1) as r", [id]))[0].r;
  };
  const idOf = async (r: Report) => (await issue((await send(r)).link)).id as string;

  test("a main admin sees what came from one connection, and only what nobody has touched", async () => {
    const [a, b, taken, noted] = [await idOf({ sender: "flood" }), await idOf({ sender: "flood" }), await idOf({ sender: "flood" }), await idOf({ sender: "flood" })];
    const elsewhere = await idOf({ sender: "another" });
    const old = await idOf({ sender: "flood" });
    await asOwner(db);
    await q("update public.student_help_sent set at = now() - interval '2 days' where issue_id = $1", [old]);
    await as(kasun);
    await q("select public.student_issue_set($1, 'holder', null, $2)", [taken, kasun.id]);
    await q("select public.student_issue_note($1, 'called them', $2)", [noted, randomUUID()]);
    const seen = await sender(owner, a);
    expect(seen.blocked).toBe(false);
    expect(seen.reports.map((r: { id: string }) => r.id)).toEqual([b, a]);
    expect(await sender(kasun, a)).toBeNull();

    // Somebody else's report, a touched one and one of ours are left alone even when asked for.
    await as(owner);
    const gone = (await q("select public.student_help_remove($1) as r", [[a, b, taken, noted]]))[0].r;
    expect([...gone].sort()).toEqual([a, b].sort());
    await asOwner(db);
    const left = async () => (await q("select id from public.student_issues where id = any ($1) and removed_at is null", [[a, b, taken, noted, elsewhere]])).map((r) => r.id).sort();
    expect(await left()).toEqual([taken, noted, elsewhere].sort());
    await as(owner);
    expect((await q("select public.student_issues_undo($1) as n", [[a, b]]))[0].n).toBe(2);
    expect((await sender(owner, a)).reports).toHaveLength(2);
    await asOwner(db);
    expect(await left()).toHaveLength(5);
  });

  test("a block stops that connection for a day, and can be taken back", async () => {
    const id = await idOf({ sender: "flood" });
    await as(owner);
    await q("select public.student_help_block($1, true)", [id]);
    expect((await sender(owner, id)).blocked).toBe(true);
    expect(await send({ sender: "flood" })).toEqual({ stop: "many" });
    expect(await send({ sender: "another" })).toHaveProperty("link");
    await as(owner);
    await q("select public.student_help_block($1, false)", [id]);
    expect(await send({ sender: "flood" })).toHaveProperty("link");
    await as(owner);
    await q("select public.student_help_block($1, true)", [id]);
    await asOwner(db);
    await q("update public.student_help_blocked set until = now() - interval '1 minute' where true");
    expect(await send({ sender: "flood" })).toHaveProperty("link");
  });

  test("nobody else may do it", async () => {
    const id = await idOf({});
    for (const who of [{ kind: "anon" } as Actor, outsider, kasun]) {
      await as(who);
      expect(await outcome(db, "select public.student_help_remove($1)", [[id]])).toBe("42501");
      expect(await outcome(db, "select public.student_help_block($1, true)", [id])).toBe("42501");
      expect(await outcome(db, "select * from public.student_help_blocked")).toBe("42501");
    }
  });
});

test("a broken report is refused", async () => {
  await server();
  for (const bad of [{ name: "  " }, { words: " " }, { phone: "077" }, { no: "12ab" }, { kind: "returned" }, { kind: "x" }])
    expect(await outcome(db, SEND, values(bad))).toBe("22023");
});

describe("the student's own page", () => {
  test("shows one ticket and nothing about people or notes", async () => {
    const { ticket: no, link } = await send({ name: "Secret Name", phone: "94770991234", no: "998803", words: "my own words" });
    const i = await issue(link);
    await as(kasun);
    await q("select public.student_issue_note($1, 'a note for the team', $2)", [i.id, randomUUID()]);
    await q("select public.student_issue_set($1, 'waybill', null, 'EX990001')", [i.id]);
    const page = await ticket(link);
    expect(page).toMatchObject({ ticket: no, kind: "tute", words: "my own words", status: "pending", waybill: "EX990001", working: null, resolved: null, stars: null });
    for (const secret of ["Secret", "94770991234", "998803", "note", "Kasun", i.id, link]) expect(JSON.stringify(page)).not.toContain(secret);
    // Neither the ticket's id nor a made-up link opens anything.
    expect(await ticket(i.id)).toBeNull();
    expect(await ticket(randomUUID())).toBeNull();
  });

  test("our words stay ours, and Blocked reads as working on it", async () => {
    const id = randomUUID();
    await as(kasun);
    await q("select public.student_issue_new($1, 2027, 'Student Example', '', '', 'lms', 'calls every day, be careful')", [id]);
    await asOwner(db);
    const [{ link }] = await q("select link from public.student_issues where id = $1", [id]);
    expect((await ticket(link)).words).toBeNull();
    await set(kasun, link, "in_progress");
    await set(kasun, link, "blocked");
    const page = await ticket(link);
    expect(page.status).toBe("in_progress");
    expect(page.working).not.toBeNull();
  });

  test("a removed ticket opens nothing", async () => {
    const { link } = await send();
    const i = await issue(link);
    await as(owner);
    await q("select public.student_issue_remove($1)", [i.id]);
    expect(await ticket(link)).toBeNull();
    expect(await rate(link, 5)).toBe(false);
    expect(await again(link, "hello")).toBe(false);
  });
});

test("stars: once, only when resolved, counted for who solved it, and only a main admin sees them", async () => {
  const { link } = await send();
  expect(await rate(link, 5)).toBe(false);
  await set(kasun, link, "resolved");
  expect(await rate(link, 4)).toBe(true);
  expect(await rate(link, 1)).toBe(false);
  expect((await ticket(link)).stars).toBe(4);
  await server();
  expect(await outcome(db, "select public.student_help_rate($1, 6)", [link])).toBe("22023");
  const i = await issue(link);
  const seen = await setup(owner);
  expect(seen.stars[i.id]).toBe(4);
  expect(seen.people[kasun.id]).toEqual({ stars: 4, n: 1 });
  expect(Object.keys(await setup(kasun)).sort()).toEqual(["names", "open"]);
  await as(outsider);
  expect(await outcome(db, "select public.student_help_setup()")).toBe("42501");
});

test("still wrong: it opens again with the student's words, its person is told, and the new answer can get new stars", async () => {
  const { link } = await send();
  expect(await again(link, "not resolved yet")).toBe(false);
  await set(kasun, link, "resolved");
  await rate(link, 5);
  expect(await again(link, "the wrong tute came")).toBe(true);
  expect(await again(link, "twice")).toBe(false);
  const i = await issue(link);
  expect(i).toMatchObject({ status: "pending", state: "open", holder: kasun.id, solved_by: null, solved_at: null });
  expect(i.last_step).toMatchObject({ kind: "reopened", by: "Student" });
  const told = await q("select title, body from public.notifications where user_id = $1 and link like '%' || $2", [kasun.id, i.id]);
  expect(told).toEqual([{ title: `The student says ${i.ticket} is not done`, body: "Student Example, the wrong tute came" }]);
  expect((await ticket(link)).stars).toBeNull();
  await set(kasun, link, "resolved");
  expect((await ticket(link)).stars).toBeNull();
  expect(await rate(link, 2)).toBe(true);
  expect((await setup(owner)).stars[i.id]).toBe(2);
});

test("a student ID of somebody else is a warning for the team only", async () => {
  await asOwner(db);
  await q("insert into public.mark_students (student_no, full_name, exam_year) values ('998801', 'Real Owner', 2027), ('998802', 'Same Example', 2027)");
  const wrong = await send({ no: "998801" });
  const right = await send({ no: "998802", name: "same example" });
  expect(wrong).toEqual({ ticket: expect.any(String), link: expect.any(String) });
  const { names } = await setup(kasun);
  expect(names[(await issue(wrong.link)).id]).toBe("Real Owner");
  expect(names[(await issue(right.link)).id]).toBeUndefined();
  expect(JSON.stringify(await ticket(wrong.link))).not.toContain("Real Owner");
});

test("photos: the team reads them, nobody else reads or adds one", async () => {
  await asOwner(db);
  expect((await q("select public from storage.buckets where id = 'issue-photos'"))[0].public).toBe(false);
  await q("insert into storage.objects (bucket_id, name) values ('issue-photos', 'a.jpg')");
  const count = "select count(*)::int as n from storage.objects where bucket_id = 'issue-photos'";
  const seen: number[] = [];
  for (const who of [kasun, owner, outsider, { ...kasun, aal: "aal1" as const }]) {
    await as(who);
    seen.push((await q(count))[0].n);
    expect(await outcome(db, "insert into storage.objects (bucket_id, name) values ('issue-photos', 'b.jpg')")).toBe("42501");
  }
  expect(seen).toEqual([1, 1, 0, 0]);
});
