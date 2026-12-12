// Copying bank details for WhatsApp is logged like the payroll CSV, and only main admins can log it.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let main: Actor;
let admin: Actor;
let memberId = "";

const lastSummary = async () => {
  await asOwner(db);
  const { rows } = await db.query(
    "select summary, target_user_id from public.activity_log where action = 'payroll.bank_copied' order by id desc limit 1",
  );
  return rows[0] as { summary: string; target_user_id: string | null } | undefined;
};

beforeAll(async () => {
  db = await session();
  main = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  admin = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  memberId = await createPerson(db, { name: "Minupama Perera" });
});
afterAll(() => db.end());

describe("payroll.bank_copied", () => {
  test("one member names them", async () => {
    await actAs(db, main);
    await db.query("select public.log_event('payroll.bank_copied', $1, $2)", [
      memberId,
      JSON.stringify({ month_label: "December 2026" }),
    ]);
    const row = await lastSummary();
    expect(row?.summary).toBe("Copied the bank details of Minupama Perera for December 2026");
    expect(row?.target_user_id).toBe(memberId);
  });

  test("many members gives the count", async () => {
    await actAs(db, main);
    await db.query("select public.log_event('payroll.bank_copied', null, $1)", [
      JSON.stringify({ month_label: "December 2026", members: 6 }),
    ]);
    expect((await lastSummary())?.summary).toBe("Copied the bank details of 6 members for December 2026");
  });

  test("only main admins", async () => {
    await actAs(db, admin);
    expect(await outcome(db, "select public.log_event('payroll.bank_copied', null, '{}')")).toBe("42501");
  });

  test("other events still work", async () => {
    await actAs(db, main);
    expect(await outcome(db, "select public.log_event('payroll.exported', null, '{}')")).toBe("ok");
    expect(await outcome(db, "select public.log_event('payroll.nope', null, '{}')")).toBe("22023");
  });
});
