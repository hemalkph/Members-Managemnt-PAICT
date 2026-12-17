// Blockers and corrections: one acknowledgement however many click, only
// reviewers tag corrections, a resolution needs a note, a reopen is one issue,
// and nothing here moves a paper's stage or touches pay.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let admin: Actor;
let member: Actor;
let other: Actor;
let task = "";
let stage = "";
let submission = "";

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const raise = async (who: Actor, target: string, on: string, kind: string, category = "missing_info", note: string | null = null) => {
  await actAs(db, who);
  return outcome(db, "select public.raise_work_issue($1, $2, $3, $4, 'normal', $5)", [target, on, kind, category, note]);
};
const move = async (who: Actor, issue: string, version: number, next: string, note: string | null = null) => {
  await actAs(db, who);
  return outcome(db, "select public.transition_work_issue($1, $2, $3, $4)", [issue, version, next, note]);
};
const issueOn = async (column: string, value: string) => {
  await asOwner(db);
  return (await q(`select * from public.work_issues where ${column} = $1 order by created_at desc limit 1`, [value]))[0];
};
const notes = async (user: string, kind: string) => {
  await asOwner(db);
  return (await q("select count(*)::int as n from public.notifications where user_id = $1 and kind = $2", [user, kind]))[0].n;
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db) };
  other = { kind: "user", id: await createPerson(db) };
  await asOwner(db);
  task = (await q("insert into public.tasks (title, assignee_id, created_by) values ('Print tutes', $1, $2) returning id", [id(member), id(admin)]))[0].id;
  const paper = (await q("insert into public.papers (title, exam_day, created_by) values ('Issue paper', current_date + 7, $1) returning id", [id(admin)]))[0].id;
  stage = (
    await q("insert into public.paper_stages (paper_id, stage, position, status, owner_id) values ($1, 'create_si', 1, 'in_progress', $2) returning id", [
      paper,
      id(member),
    ])
  )[0].id;
  const section = (await q("insert into public.sections (name) values ('Issue test') returning id"))[0].id;
  const role = (await q("insert into public.roles (section_id, name) values ($1, 'Typist') returning id", [section]))[0].id;
  await q("insert into public.member_roles (user_id, role_id) values ($1, $2)", [id(member), role]);
  await actAs(db, member);
  submission = (
    await q(
      `insert into public.submissions (user_id, role_id, work_month, title, quantity, date_done)
       values ($1, $2, current_date, 'Typed paper', 1, current_date) returning id`,
      [id(member), role],
    )
  )[0].id;
});
afterAll(() => db.end());

describe("raising", () => {
  test("a member raises a blocker on their own task, it goes to whoever gave it", async () => {
    expect(await raise(member, "task", task, "blocker", "missing_info", "No address list")).toBe("ok");
    const issue = await issueOn("task_id", task);
    expect(issue.owner_id).toBe(id(admin));
    expect(await notes(id(admin), "issue.blocker")).toBe(1);
    expect(await raise(other, "task", task, "blocker")).toBe("42501");
  });

  test("a blocker on a stage leaves the paper's stage alone", async () => {
    expect(await raise(member, "stage", stage, "blocker", "file_problem")).toBe("ok");
    await asOwner(db);
    expect((await q("select status from public.paper_stages where id = $1", [stage]))[0].status).toBe("in_progress");
  });

  test("only a reviewer tags a correction, and pay is untouched", async () => {
    expect(await raise(other, "submission", submission, "correction", "accuracy")).toBe("42501");
    expect(await raise(admin, "submission", submission, "correction", "accuracy", "Q4 answer")).toBe("ok");
    const issue = await issueOn("submission_id", submission);
    expect(issue.owner_id).toBe(id(member));
    expect((await q("select status from public.submissions where id = $1", [submission]))[0].status).toBe("pending");
  });

  test("nobody writes the tables directly", async () => {
    await actAs(db, admin);
    expect(await outcome(db, "insert into public.work_issues (task_id, kind, category) values ($1, 'blocker', 'other')", [task])).toBe("42501");
    expect(await outcome(db, "update public.work_issues set state = 'resolved'")).toBe("42501");
  });
});

describe("moving on", () => {
  test("two acknowledgements of the same version give one", async () => {
    const issue = await issueOn("task_id", task);
    expect(await move(admin, issue.id, issue.version, "acknowledged")).toBe("ok");
    expect(await move(admin, issue.id, issue.version, "acknowledged")).toBe("40001");
    expect(await notes(id(member), "issue.acknowledged")).toBe(1);
  });

  test("resolving needs a note", async () => {
    const issue = await issueOn("task_id", task);
    expect(await move(admin, issue.id, issue.version, "resolved", "  ")).toBe("22023");
    expect(await move(admin, issue.id, issue.version, "resolved", "Sent the list")).toBe("ok");
  });

  test("someone not on the issue cannot move it", async () => {
    const issue = await issueOn("stage_id", stage);
    expect(await move(other, issue.id, issue.version, "acknowledged")).toBe("42501");
  });

  test("a reopen is the same issue, counted once", async () => {
    const issue = await issueOn("task_id", task);
    expect(await move(member, issue.id, issue.version, "open", "Still missing two schools")).toBe("ok");
    await asOwner(db);
    const after = (await q("select state, reopened from public.work_issues where id = $1", [issue.id]))[0];
    expect(after).toEqual({ state: "open", reopened: 1 });
    expect((await q("select count(*)::int as n from public.work_issues where task_id = $1 and state <> 'resolved'", [task]))[0].n).toBe(1);
    expect((await q("select count(*)::int as n from public.work_issue_events where issue_id = $1", [issue.id]))[0].n).toBe(4);
  });
});
