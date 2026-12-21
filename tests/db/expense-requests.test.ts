// Expense requests: no self-approval, one reimbursement, a receipt before acceptance, no edits after
// a decision, private receipts, and printing or Speed Post costs kept where they already are.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let member: Actor;
let other: Actor;
let boss: Actor;
let boss2: Actor;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const user = (uid: string): Actor => ({ kind: "user", id: uid, aal: "aal2" });

let receiptN = 0;
/** Submit as `who`. Paid expenses carry a receipt in the member's folder. */
async function submit(who: Actor, kind: "paid" | "purchase", amount = 1500, category = "stationery") {
  await actAs(db, who);
  receiptN += 1;
  const receipt = kind === "paid" ? `${id(who)}/r${receiptN}.jpg` : null;
  const [row] = await q(
    `select public.submit_expense(null, 0, $1, $2, 'Markers', '', $3, $4, null, null, 'me', '', $5, $6) as id`,
    [kind, category, amount, kind === "paid" ? "2026-11-10" : null, receipt, receipt ? "r.jpg" : null],
  );
  return row.id as string;
}
const version = async (rid: string) => {
  await asOwner(db);
  return (await q("select version from public.expense_requests where id = $1", [rid]))[0].version as number;
};
const decide = async (who: Actor, rid: string, decision: string, note = "", ref: string | null = null, v?: number) => {
  const ver = v ?? (await version(rid));
  await actAs(db, who);
  return outcome(db, "select public.decide_expense($1, $2, $3, $4, null, $5)", [rid, ver, decision, note, ref]);
};

beforeAll(async () => {
  db = await session();
  member = user(await createPerson(db));
  other = user(await createPerson(db));
  boss = user(await createPerson(db, { mainAdmin: true }));
  boss2 = user(await createPerson(db, { mainAdmin: true }));
});
afterAll(() => db.end());

describe("expense requests", () => {
  test("a main admin can't decide their own request; another main admin can", async () => {
    const rid = await submit(boss, "paid");
    expect(await decide(boss, rid, "accept_receipt")).toBe("42501");
    expect(await decide(boss2, rid, "accept_receipt")).toBe("ok");
  });

  test("members can't decide, and a decline needs a reason", async () => {
    const rid = await submit(member, "paid");
    expect(await decide(other, rid, "accept_receipt")).toBe("42501");
    expect(await decide(boss, rid, "decline", "")).toBe("P0001");
    expect(await decide(boss, rid, "decline", "Not a class cost")).toBe("ok");
  });

  test("an expense is reimbursed once, and counts once in the month's costs", async () => {
    const rid = await submit(member, "paid", 2500);
    expect(await decide(boss, rid, "accept_receipt")).toBe("ok");
    expect(await decide(boss, rid, "reimburse", "", "")).toBe("P0001");
    const v = await version(rid);
    expect(await decide(boss, rid, "reimburse", "", "CASH-1", v)).toBe("ok");
    expect(await decide(boss2, rid, "reimburse", "", "CASH-2", v)).toBe("40001");
    expect(await decide(boss2, rid, "reimburse", "", "CASH-2")).toBe("P0001");

    await actAs(db, boss);
    const [row] = await q(
      "select e.state, e.actual_amount::text as amount, e.reimbursed_ref from public.expense_requests e where id = $1",
      [rid],
    );
    expect(row).toEqual({ state: "reimbursed", amount: "2500.00", reimbursed_ref: "CASH-1" });
    const items = await q("select amount::text from public.money_cost_items('2026-11-01') where source = $1", [
      `expense:${rid}`,
    ]);
    expect(items).toEqual([{ amount: "2500.00" }]);
    const [month] = await q("select expenses::text as e from public.money_expenses('2026-11-01', '2026-11-01')");
    expect(Number(month.e)).toBeGreaterThanOrEqual(2500);
  });

  test("a receipt is needed before a cost is accepted", async () => {
    await actAs(db, member);
    expect(
      await outcome(
        db,
        "select public.submit_expense(null, 0, 'paid', 'stationery', 'No receipt', '', 100, '2026-11-02', null, null, 'me', '', null, null)",
      ),
    ).toBe("P0001");

    const rid = await submit(member, "purchase", 4000);
    expect(await decide(boss, rid, "accept_receipt")).toBe("P0001");
    expect(await decide(boss, rid, "authorise")).toBe("ok");
    expect(await decide(boss, rid, "accept_receipt")).toBe("P0001");

    const v = await version(rid);
    await actAs(db, member);
    expect(
      await outcome(db, "select public.add_expense_receipt($1, $2, $3, 'bill.pdf', 3800, '2026-11-12', 'INV-9')", [
        rid,
        v,
        `${id(member)}/bill-${rid}.pdf`,
      ]),
    ).toBe("ok");
    expect(await decide(boss, rid, "accept_receipt")).toBe("ok");
    await asOwner(db);
    expect((await q("select actual_amount::text as a from public.expense_requests where id = $1", [rid]))[0].a).toBe(
      "3800.00",
    );
  });

  test("a request can't be edited after a decision", async () => {
    const rid = await submit(member, "purchase", 900);
    const v = await version(rid);
    expect(await decide(boss, rid, "authorise")).toBe("ok");
    await actAs(db, member);
    expect(
      await outcome(
        db,
        "select public.submit_expense($1, $2, 'purchase', 'stationery', 'Markers', '', 90000, null, null, null, 'me', '', null, null)",
        [rid, v],
      ),
    ).toBe("40001");
  });

  test("receipts are private to the member and main admins", async () => {
    await actAs(db, member);
    expect(
      await outcome(db, "insert into storage.objects (bucket_id, name) values ('expense-receipts', $1)", [
        `${id(member)}/own.jpg`,
      ]),
    ).toBe("ok");
    expect(
      await outcome(db, "insert into storage.objects (bucket_id, name) values ('expense-receipts', $1)", [
        `${id(other)}/x.jpg`,
      ]),
    ).toBe("42501");
    await actAs(db, other);
    expect(
      await q("select 1 from storage.objects where bucket_id = 'expense-receipts' and name = $1", [
        `${id(member)}/own.jpg`,
      ]),
    ).toHaveLength(0);
    expect(await q("select 1 from public.expense_requests where requested_by = $1", [id(member)])).toHaveLength(0);
    await actAs(db, boss);
    expect(
      await q("select 1 from storage.objects where bucket_id = 'expense-receipts' and name = $1", [
        `${id(member)}/own.jpg`,
      ]),
    ).toHaveLength(1);

    // A request can't point at someone else's receipt.
    await actAs(db, other);
    expect(
      await outcome(
        db,
        "select public.submit_expense(null, 0, 'paid', 'stationery', 'Theirs', '', 100, '2026-11-02', null, null, 'me', '', $1, 'x.jpg')",
        [`${id(member)}/own.jpg`],
      ),
    ).toBe("42501");
  });

  test("printing and Speed Post costs stay in Tutes and Speed Post", async () => {
    await actAs(db, member);
    for (const category of ["printing", "postage"]) {
      expect(
        await outcome(
          db,
          "select public.submit_expense(null, 0, 'paid', $1, 'Print', '', 100, '2026-11-02', null, null, 'me', '', $2, 'p.jpg')",
          [category, `${id(member)}/${category}.jpg`],
        ),
      ).toBe("P0001");
    }
  });

  test("nobody writes the tables directly, and anon reads nothing", async () => {
    await actAs(db, member);
    expect(
      await outcome(
        db,
        "insert into public.expense_requests (kind, category, title, amount) values ('paid', 'other', 'x', 1)",
      ),
    ).toBe("42501");
    expect(await outcome(db, "truncate public.expense_requests")).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.expense_requests")).toBe("42501");
  });
});
