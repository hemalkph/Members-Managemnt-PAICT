// Receipt sent record: a main admin marks a paid payslip's receipt as sent; marking the
// payslip not paid clears it; the public receipt never shows it.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let main: Actor;
let member: Actor;
let payoutId = "";
let token = "";

const MONTH = "2019-07-01";
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

const sentAt = async () => {
  await asOwner(db);
  const [r] = await q("select receipt_sent_at from public.payouts where id = $1", [payoutId]);
  return r.receipt_sent_at as Date | null;
};
const setPaid = async (paid: boolean) => {
  await actAs(db, main);
  await q("select public.set_payouts_paid(array[$1::uuid], $2, $3::date, null)", [
    payoutId,
    paid,
    paid ? "2020-07-05" : null,
  ]);
};
const markSent = async (actor: Actor = main) => {
  await actAs(db, actor);
  const [r] = await q("select public.mark_receipt_sent($1) as at", [payoutId]);
  return r.at as Date;
};

beforeAll(async () => {
  db = await session();
  main = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  const memberId = await createPerson(db, { name: "Nimal Silva" });
  member = { kind: "user", id: memberId };
  await asOwner(db);
  await q("insert into public.pay_months (month) values ($1)", [MONTH]);
  const [row] = await q(
    `insert into public.payouts (month, payslip_no, user_id, member_name, member_email, salary_amount)
     values ($1, 'PS-TEST-SENT-1', $2, 'Nimal Silva', 'n@example.test', 15000)
     returning id, receipt_token::text as t`,
    [MONTH, memberId],
  );
  payoutId = row.id;
  token = row.t;
});
afterAll(() => db.end());

describe("receipt sent record", () => {
  test("new payouts are unsent", async () => {
    expect(await sentAt()).toBeNull();
  });

  test("unpaid payslip can't be marked sent", async () => {
    await actAs(db, main);
    expect(await outcome(db, "select public.mark_receipt_sent($1)", [payoutId])).toBe("P0001");
  });

  test("main admin marks it sent", async () => {
    await setPaid(true);
    const at = await markSent();
    expect(at).toBeInstanceOf(Date);
    expect((await sentAt())?.getTime()).toBe(at.getTime());
  });

  test("marking again moves the time forward", async () => {
    const first = (await sentAt())!;
    const second = await markSent();
    expect(second.getTime()).toBeGreaterThanOrEqual(first.getTime());
  });

  test("only main admins", async () => {
    await actAs(db, member);
    expect(await outcome(db, "select public.mark_receipt_sent($1)", [payoutId])).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select public.mark_receipt_sent($1)", [payoutId])).toBe("42501");
  });

  test("marking not paid clears it", async () => {
    expect(await sentAt()).not.toBeNull();
    await setPaid(false);
    expect(await sentAt()).toBeNull();
    await setPaid(true);
    expect(await sentAt()).toBeNull();
  });

  test("public receipt never shows it", async () => {
    await markSent();
    await actAs(db, { kind: "anon" });
    const rows = await q("select * from public.payout_receipt($1::uuid)", [token]);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0])).not.toContain("receipt_sent_at");
  });
});
