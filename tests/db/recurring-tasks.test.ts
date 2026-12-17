// Recurring tasks: the dates match the rule across month ends, running twice
// makes one task a day, and pausing or a broken series leaves existing work alone.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let admin: Actor;
let member: Actor;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

type Series = { frequency?: string; weekdays?: number[]; month_day?: number | null; starts_on?: string; ends_on?: string | null; type_id?: string | null };
const addSeries = async (title: string, s: Series = {}) => {
  await actAs(db, admin);
  return (
    await q(
      `insert into public.task_series (title, assignee_id, frequency, weekdays, month_day, starts_on, ends_on, type_id, created_by)
       values ($1, $2, $3, $4::smallint[], $5, coalesce($6::date, (now() at time zone 'Asia/Colombo')::date), $7, $8, $9) returning id`,
      [title, id(member), s.frequency ?? "weekly", s.weekdays ?? [1, 2, 3, 4, 5, 6, 7], s.month_day ?? null, s.starts_on ?? null, s.ends_on ?? null, s.type_id ?? null, id(admin)],
    )
  )[0].id as string;
};
const days = async (series: string, from: string, to: string) => {
  await asOwner(db);
  return (await q("select to_char(d, 'YYYY-MM-DD') as d from public.task_series_days((select s from public.task_series s where id = $1), $2, $3) d", [series, from, to])).map(
    (r) => r.d,
  );
};
const run = async () => {
  await actAs(db, admin);
  return (await q("select public.generate_recurring_tasks() as n"))[0].n as number;
};
const made = async (series: string) => {
  await asOwner(db);
  return (await q("select count(*)::int as n from public.task_occurrences where series_id = $1 and task_id is not null", [series]))[0].n as number;
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db) };
});
afterAll(() => db.end());

describe("dates", () => {
  test("a monthly 31st falls on the last day of shorter months", async () => {
    const s = await addSeries("Month end report", { frequency: "monthly", month_day: 31, starts_on: "2027-01-01" });
    expect(await days(s, "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  test("a monthly 29th falls on February 29 only in a leap year", async () => {
    const s = await addSeries("Stock count", { frequency: "monthly", month_day: 29, starts_on: "2027-01-01" });
    expect(await days(s, "2027-02-01", "2027-02-28")).toEqual(["2027-02-28"]);
    expect(await days(s, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });

  test("weekly days respect the start and end", async () => {
    // 2027-03-01 is a Monday.
    const s = await addSeries("Upload recordings", { weekdays: [1, 4], starts_on: "2027-03-02", ends_on: "2027-03-11" });
    expect(await days(s, "2027-03-01", "2027-03-31")).toEqual(["2027-03-04", "2027-03-08", "2027-03-11"]);
  });

  test("a rule without days is refused", async () => {
    await actAs(db, admin);
    expect(
      await outcome(db, "insert into public.task_series (title, assignee_id, frequency, weekdays, starts_on, created_by) values ('x y', $1, 'weekly', '{}', current_date, $2)", [
        id(member),
        id(admin),
      ]),
    ).toBe("23514");
  });
});

describe("making tasks", () => {
  test("two runs on the same day make one task per date", async () => {
    const s = await addSeries("Daily attendance");
    await run();
    await run();
    expect(await made(s)).toBe(8);
    await asOwner(db);
    const dupes = await q("select due_date from public.tasks where title = 'Daily attendance' group by due_date having count(*) > 1");
    expect(dupes.length).toBe(0);
  });

  test("a paused series makes nothing and leaves made tasks alone", async () => {
    const s = await addSeries("Paused series");
    await run();
    const before = await made(s);
    await asOwner(db);
    await q("delete from public.task_occurrences where series_id = $1 and day = (select max(day) from public.task_occurrences where series_id = $1)", [s]);
    await q("update public.task_series set paused = true where id = $1", [s]);
    await run();
    expect(await made(s)).toBe(before - 1);
    expect((await q("select count(*)::int as n from public.tasks where title = 'Paused series'"))[0].n).toBe(before);
  });

  test("an inactive member is logged, then tried again once fixed", async () => {
    const s = await addSeries("Inactive check");
    await asOwner(db);
    await q("update public.profiles set is_active = false where id = $1", [id(member)]);
    await run();
    expect(await made(s)).toBe(0);
    const errors = await q("select error from public.task_occurrences where series_id = $1", [s]);
    expect(errors.length).toBe(8);
    expect(errors[0].error).toMatch(/no longer active/);
    await asOwner(db);
    await q("update public.profiles set is_active = true where id = $1", [id(member)]);
    await run();
    expect(await made(s)).toBe(8);
  });

  test("a task type that now needs a field the series lacks is logged", async () => {
    await asOwner(db);
    const type = (
      await q(`insert into public.task_types (name, fields) values ('Recording', '[{"id":"url","label":"Video URL","kind":"text","required":true}]') returning id`)
    )[0].id;
    const s = await addSeries("Typed series", { type_id: type });
    await run();
    expect(await made(s)).toBe(0);
    await asOwner(db);
    expect((await q("select error from public.task_occurrences where series_id = $1 limit 1", [s]))[0].error).toMatch(/needs fields/);
  });

  test("members cannot see or run series", async () => {
    await actAs(db, member);
    expect((await q("select * from public.task_series")).length).toBe(0);
    expect(await outcome(db, "select public.generate_recurring_tasks()")).toBe("42501");
  });
});
