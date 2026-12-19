// Cost splits: main admins only, at most 100%, each class once, history kept, and a cost that
// already belongs to one class can't be split again.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let boss: Actor;
let boss2: Actor;
let admin: Actor;
let classA = "";
let classB = "";
let member: Actor;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const user = (uid: string): Actor => ({ kind: "user", id: uid, aal: "aal2" });
const split = (shares: { class_id: string; bp: number }[], source = "post:round-1") =>
  outcome(db, "select public.save_cost_split($1, '2026-11-01', $2::jsonb)", [source, JSON.stringify(shares)]);

beforeAll(async () => {
  db = await session();
  boss = user(await createPerson(db, { mainAdmin: true }));
  boss2 = user(await createPerson(db, { mainAdmin: true }));
  admin = user(await createPerson(db, { admin: true }));
  member = user(await createPerson(db));
  const batch = await createBatch(db);
  await asOwner(db);
  classA = (await q("insert into public.fee_classes (batch_id, name) values ($1, 'Margin A') returning id", [batch]))[0]
    .id;
  classB = (await q("insert into public.fee_classes (batch_id, name) values ($1, 'Margin B') returning id", [batch]))[0]
    .id;
});
afterAll(() => db.end());

describe("cost splits", () => {
  test("only main admins split costs", async () => {
    for (const who of [admin, member]) {
      await actAs(db, who);
      expect(await split([{ class_id: classA, bp: 10000 }])).toBe("42501");
      expect(await outcome(db, "select * from public.money_cost_items('2026-11-01')")).toBe("42501");
    }
  });

  test("an oversubscribed split or a repeated class is refused", async () => {
    await actAs(db, boss);
    expect(
      await split([
        { class_id: classA, bp: 6000 },
        { class_id: classB, bp: 5000 },
      ]),
    ).toBe("P0001");
    expect(
      await split([
        { class_id: classA, bp: 5000 },
        { class_id: classA, bp: 5000 },
      ]),
    ).toBe("P0001");
    expect(await split([{ class_id: classA, bp: 0 }])).toBe("P0001");
  });

  test("saving again keeps the old split in the history, and an empty split removes it", async () => {
    await actAs(db, boss);
    expect(
      await split([
        { class_id: classA, bp: 3334 },
        { class_id: classB, bp: 6666 },
      ]),
    ).toBe("ok");
    await actAs(db, boss2);
    expect(await split([{ class_id: classA, bp: 5000 }])).toBe("ok");
    const rows = await q(
      "select replaced_at is null as live, shares from public.cost_splits where source = 'post:round-1' order by created_at",
    );
    expect(rows.map((r) => r.live)).toEqual([false, true]);
    expect(rows[1].shares).toEqual([{ class_id: classA, bp: 5000 }]);
    expect(await split([])).toBe("ok");
    expect(
      await q("select 1 from public.cost_splits where source = 'post:round-1' and replaced_at is null"),
    ).toHaveLength(0);
  });

  test("an expense for one class can't also be split", async () => {
    const m = (member as { id: string }).id;
    await actAs(db, member);
    const [{ id }] = await q(
      "select public.submit_expense(null, 0, 'paid', 'venue', 'Hall', '', 5000, '2026-11-05', $1, null, 'organisation', '', $2, 'h.jpg') as id",
      [classA, `${m}/hall.jpg`],
    );
    await actAs(db, boss);
    expect(await outcome(db, "select public.decide_expense($1, 1, 'accept_receipt', '')", [id])).toBe("ok");
    expect(await split([{ class_id: classB, bp: 10000 }], `expense:${id}`)).toBe("P0001");
    const [item] = await q("select class_id from public.money_cost_items('2026-11-01') where source = $1", [
      `expense:${id}`,
    ]);
    expect(item.class_id).toBe(classA);
  });

  test("nobody writes splits directly", async () => {
    await actAs(db, boss);
    expect(
      await outcome(db, "insert into public.cost_splits (source, month, shares) values ('post:x', '2026-11-01', '[]')"),
    ).toBe("42501");
  });
});
