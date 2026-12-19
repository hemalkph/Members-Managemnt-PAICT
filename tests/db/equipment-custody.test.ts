// Equipment: unique tags, one holder at a time, only the person it is offered to acknowledges,
// a damaged item goes to repair and can't be issued, and an item out can't be retired.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let editor: Actor;
let alice: Actor;
let bob: Actor;
let n = 0;

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const user = (uid: string, aal: "aal1" | "aal2" = "aal2"): Actor => ({ kind: "user", id: uid, aal });

async function newAsset() {
  n += 1;
  await actAs(db, editor);
  return (await q("select public.save_asset(null, $1, 'Projector', '') as id", [`PJ-${n}`]))[0].id as string;
}
async function asset(aid: string) {
  await asOwner(db);
  return (await q("select state, holder_id, condition, version from public.equipment_assets where id = $1", [aid]))[0];
}
async function move(
  who: Actor,
  aid: string,
  event: string,
  member: string | null = null,
  condition: string | null = null,
) {
  const { version } = await asset(aid);
  await actAs(db, who);
  return outcome(db, "select public.move_asset($1, $2, $3, $4, $5, null, '')", [
    aid,
    version,
    event,
    member,
    condition,
  ]);
}

beforeAll(async () => {
  db = await session();
  editor = user(await createPerson(db, { pageAccess: { equipment: "edit" } }));
  alice = user(await createPerson(db), "aal1");
  bob = user(await createPerson(db), "aal1");
});
afterAll(() => db.end());

describe("equipment custody", () => {
  test("tags are unique, ignoring case and spaces", async () => {
    await newAsset();
    await actAs(db, editor);
    expect(await outcome(db, "select public.save_asset(null, ' pj-1 ', 'Another', '')")).toBe("23505");
    await actAs(db, alice);
    expect(await outcome(db, "select public.save_asset(null, 'NEW-1', 'Mine', '')")).toBe("42501");
  });

  test("only the member it is offered to can acknowledge it", async () => {
    const aid = await newAsset();
    expect(await move(editor, aid, "offer", id(alice))).toBe("ok");
    expect(await move(bob, aid, "acknowledge")).toBe("42501");
    expect(await move(alice, aid, "acknowledge")).toBe("ok");
    expect((await asset(aid)).state).toBe("held");
    // The holder sees their item and its history; someone else doesn't.
    await actAs(db, alice);
    expect(await q("select 1 from public.equipment_assets where id = $1", [aid])).toHaveLength(1);
    await actAs(db, bob);
    expect(await q("select 1 from public.equipment_assets where id = $1", [aid])).toHaveLength(0);
  });

  test("two checkouts at once give one holder", async () => {
    const aid = await newAsset();
    const { version } = await asset(aid);
    const other = await session();
    try {
      await actAs(db, editor);
      await actAs(other, editor);
      await db.query("begin");
      await db.query("select public.move_asset($1, $2, 'offer', $3, null, null, '')", [aid, version, id(alice)]);
      const second = other
        .query("select public.move_asset($1, $2, 'offer', $3, null, null, '')", [aid, version, id(bob)])
        .then(() => "ok")
        .catch((e: { code?: string }) => e.code ?? "error");
      await new Promise((r) => setTimeout(r, 100));
      await db.query("commit");
      expect(await second).toBe("40001");
    } finally {
      await other.end();
    }
    expect((await asset(aid)).holder_id).toBe(id(alice));
  });

  test("a damaged return goes to repair, and an item awaiting repair can't be issued", async () => {
    const aid = await newAsset();
    expect(await move(editor, aid, "offer", id(alice))).toBe("ok");
    expect(await move(alice, aid, "acknowledge")).toBe("ok");
    expect(await move(alice, aid, "damage")).toBe("ok");
    expect(await move(alice, aid, "return", null, "damaged")).toBe("ok");
    expect((await asset(aid)).state).toBe("repair");
    expect(await move(editor, aid, "offer", id(bob))).toBe("P0001");
    expect(await move(editor, aid, "return", null, "good")).toBe("ok");
    expect(await move(editor, aid, "offer", id(bob))).toBe("ok");
  });

  test("an item out can't be retired, and stays with its holder after their account is deactivated", async () => {
    const aid = await newAsset();
    const carol = await createPerson(db);
    expect(await move(editor, aid, "offer", carol)).toBe("ok");
    expect(await move(user(carol, "aal1"), aid, "acknowledge")).toBe("ok");
    await asOwner(db);
    await q("update public.profiles set is_active = false where id = $1", [carol]);
    expect(await move(editor, aid, "retire")).toBe("P0001");
    await actAs(db, editor);
    expect((await q("select holder_id from public.equipment_assets where id = $1", [aid]))[0].holder_id).toBe(carol);
    expect(await move(editor, aid, "return", null, "good")).toBe("ok");
    expect(await move(editor, aid, "retire")).toBe("ok");
    expect(await move(editor, aid, "offer", id(bob))).toBe("P0001");
  });

  test("nobody writes the tables directly", async () => {
    await actAs(db, editor);
    expect(await outcome(db, "insert into public.equipment_assets (tag, name) values ('X-1', 'x')")).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.equipment_assets")).toBe("42501");
  });
});
