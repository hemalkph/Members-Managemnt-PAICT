// assignee_load: the facts behind suggested assignees, for people who assign work only,
// and never a leave reason.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let ownerDb: pg.Client;
let lead: Actor;
let ana: Actor;
let ben: Actor;
let role: string;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => (await ownerDb.query(sql, params)).rows;
const LOAD = "select * from public.assignee_load('2027-07-01 08:00+05:30', '2027-07-01 12:00+05:30', $1, null)";

beforeAll(async () => {
  db = await session();
  ownerDb = await session();
  lead = { kind: "user", id: await createPerson(db, { pageAccess: { tasks: "edit" } }), aal: "aal2" };
  ana = { kind: "user", id: await createPerson(db) };
  ben = { kind: "user", id: await createPerson(db) };
  const section = (await own("insert into public.sections (name) values ('Load test') returning id"))[0].id;
  role = (await own("insert into public.roles (section_id, name) values ($1, 'Marker') returning id", [section]))[0].id;
  await own("insert into public.member_roles (user_id, role_id) values ($1, $2)", [id(ana), role]);
  await own(
    "insert into public.tasks (title, assignee_id, due_date) values ('Mark A', $1, '2027-07-03'), ('Mark B', $1, '2027-07-04')",
    [id(ana)],
  );
  await own(
    "insert into public.staff_shifts (kind, starts_at, ends_at, state, assignee_id) values ('office', '2027-07-01 10:00+05:30', '2027-07-01 14:00+05:30', 'published', $1)",
    [id(ben)],
  );
  await own(
    "insert into public.leave_requests (user_id, day_from, day_to, reason, state) values ($1, '2027-07-01', '2027-07-01', 'Hospital visit', 'approved')",
    [id(ben)],
  );
});
afterAll(async () => {
  await db.end();
  await ownerDb.end();
});

describe("assignee_load", () => {
  test("gives due work, role fit, clashes and time away", async () => {
    await actAs(db, lead);
    const rows = await q(LOAD, [role]);
    const a = rows.find((r) => r.user_id === id(ana));
    const b = rows.find((r) => r.user_id === id(ben));
    expect(a).toMatchObject({ has_role: true, due_work: 2, clash: false, away: false, samples: 0 });
    expect(b).toMatchObject({ has_role: false, due_work: 1, clash: true, away: true });
  });

  test("never carries a leave reason", async () => {
    await actAs(db, lead);
    expect(JSON.stringify(await q(LOAD, [null]))).not.toContain("Hospital");
  });

  test("members who don't assign work can't call it", async () => {
    await actAs(db, ana);
    expect(await outcome(db, LOAD, [null])).toBe("42501");
  });
});
