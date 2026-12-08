// Approve with a change: a reviewer may correct the quantity while approving, with a reason.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";

let db: pg.Client;
let reviewer: Actor;
let viewer: Actor;
let member: Actor;
let memberId = "";
let role = "";
let rate = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

/** The error message a statement raises, or "ok". */
async function message(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await db.query(sql, params);
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
}

/** Pending work: 8 pages at Rs 80. */
async function work(): Promise<string> {
  await asOwner(db);
  return (
    await q(
      `insert into public.submissions (user_id, role_id, rate_item_id, work_month, title, quantity, date_done)
       values ($1, $2, $3, date_trunc('month', current_date)::date, 'Model paper', 8, current_date)
       returning id`,
      [memberId, role, rate],
    )
  )[0].id as string;
}

const row = async (id: string) => {
  await asOwner(db);
  return (await q("select status, quantity, claimed_quantity, amount::float as amount from public.submissions where id = $1", [id]))[0];
};

const approveAs6 = (id: string, comment = "Two pages were blank") =>
  message("update public.submissions set status = 'approved', quantity = 6, admin_comment = $2 where id = $1", [id, comment]);

beforeAll(async () => {
  db = await session();
  reviewer = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  viewer = { kind: "user", id: await createPerson(db, { admin: true, pageAccess: { review: "view" } }), aal: "aal2" };
  memberId = await createPerson(db);
  member = { kind: "user", id: memberId, aal: "aal2" };
  await asOwner(db);
  const section = (await q("insert into public.sections (name) values ('Change test') returning id"))[0].id;
  role = (await q("insert into public.roles (section_id, name) values ($1, 'Typist') returning id", [section]))[0].id;
  rate = (await q("insert into public.rate_items (role_id, name, unit, price) values ($1, 'Page', 'pages', 80) returning id", [role]))[0].id;
});

afterAll(() => db.end());

describe("approve with a change", () => {
  test("approving with a new quantity and a reason keeps the claim and logs it", async () => {
    const id = await work();
    await actAs(db, reviewer);
    expect(await approveAs6(id)).toBe("ok");
    expect(await row(id)).toEqual({ status: "approved", quantity: 6, claimed_quantity: 8, amount: 480 });
    const log = await q(
      "select details from public.activity_log where action = 'submission.quantity_changed' and entity_id = $1",
      [id],
    );
    expect(log).toHaveLength(1);
    expect(log[0].details).toMatchObject({ from: 8, to: 6 });
  });

  test("changing quantity without approving is refused", async () => {
    const id = await work();
    await actAs(db, reviewer);
    expect(await message("update public.submissions set quantity = 6, admin_comment = 'x' where id = $1", [id])).toContain(
      "Change the quantity only while approving",
    );
    expect(
      await message("update public.submissions set status = 'rejected', quantity = 6, admin_comment = 'x' where id = $1", [id]),
    ).toContain("Change the quantity only while approving");
  });

  test("changing quantity with no reason is refused", async () => {
    const id = await work();
    await actAs(db, reviewer);
    expect(await approveAs6(id, "  ")).toContain("Change the quantity only while approving");
  });

  test("a zero quantity is refused", async () => {
    const id = await work();
    await actAs(db, reviewer);
    expect(
      await message("update public.submissions set status = 'approved', quantity = 0, admin_comment = 'x' where id = $1", [id]),
    ).toContain("Quantity must be more than 0");
  });

  test("moving it back to waiting restores the claim", async () => {
    const id = await work();
    await actAs(db, reviewer);
    await approveAs6(id);
    expect(await message("update public.submissions set status = 'pending' where id = $1", [id])).toBe("ok");
    expect(await row(id)).toEqual({ status: "pending", quantity: 8, claimed_quantity: null, amount: 640 });
  });

  test("an approved quantity can't be changed afterwards", async () => {
    const id = await work();
    await actAs(db, reviewer);
    await approveAs6(id);
    expect(await message("update public.submissions set quantity = 5, admin_comment = 'y' where id = $1", [id])).toContain(
      "Change the quantity only while approving",
    );
  });

  test("a member cannot set claimed_quantity", async () => {
    const id = await work();
    await actAs(db, member);
    expect(await message("update public.submissions set claimed_quantity = 3 where id = $1", [id])).not.toBe("ok");
    expect((await row(id)).claimed_quantity).toBeNull();
  });

  test("an admin without review edit access cannot change quantity", async () => {
    const id = await work();
    await actAs(db, viewer);
    expect(await approveAs6(id)).not.toBe("ok");
    expect((await row(id)).quantity).toBe(8);
  });

  test("the member's notification names the change", async () => {
    const id = await work();
    await actAs(db, reviewer);
    await approveAs6(id);
    await asOwner(db);
    const [n] = await q(
      "select body from public.notifications where user_id = $1 and kind = 'submission.approved' order by created_at desc limit 1",
      [memberId],
    );
    expect(n.body).toContain("Approved with a change: 8 → 6");
    expect(n.body).toContain("Two pages were blank");
  });
});
