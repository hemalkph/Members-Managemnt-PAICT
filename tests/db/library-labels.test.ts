// Paper library labels: admins save and delete them through functions; members can't
// read them; roles are linked by id; the migration seeds Print and LMS once.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270106000085_library_labels.sql";

let db: pg.Client;
let admin: Actor;
let member: Actor;
let roleA = "";
let roleB = "";
let label = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const save = "select public.save_library_label($1, $2, $3, $4, $5::uuid[]) as id";
const roles = async (id: string) => {
  await asOwner(db);
  return (await q("select role_id from public.library_label_roles where label_id = $1", [id])).map((r) => r.role_id);
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { admin: true }), aal: "aal2" };
  member = { kind: "user", id: await createPerson(db) };
  await asOwner(db);
  const section = (await q("insert into public.sections (name) values ('Labels test') returning id"))[0].id;
  const role = async (name: string) =>
    (await q("insert into public.roles (section_id, name) values ($1, $2) returning id", [section, name]))[0].id;
  roleA = await role("Marker (labels test)");
  roleB = await role("Checker (labels test)");
});
afterAll(() => db.end());

describe("library labels", () => {
  test("admin saves a label and gets its id", async () => {
    await actAs(db, admin);
    label = (await q(save, [null, " Marking ", "Hi {first_name}", "", [roleA]]))[0].id;
    expect(label).toMatch(/^[0-9a-f-]{36}$/);
    await asOwner(db);
    const [row] = await q("select name, notice from public.library_labels where id = $1", [label]);
    expect(row).toEqual({ name: "Marking", notice: null });
    expect(await roles(label)).toEqual([roleA]);
  });

  test("editing replaces the roles", async () => {
    await actAs(db, admin);
    await q(save, [label, "Marking", "Hi {first_name}", "Mark it.", [roleB]]);
    expect(await roles(label)).toEqual([roleB]);
  });

  test("a label may have no roles", async () => {
    await actAs(db, admin);
    const id = (await q(save, [null, "Empty (labels test)", "Hi", null, []]))[0].id;
    expect(await roles(id)).toEqual([]);
  });

  test("only admins", async () => {
    for (const who of [member, { kind: "anon" } as Actor]) {
      await actAs(db, who);
      expect(await outcome(db, save, [null, "Nope", "Hi", null, []])).toBe("42501");
      expect(await outcome(db, "select public.delete_library_label($1)", [label])).toBe("42501");
    }
  });

  test("limits", async () => {
    await actAs(db, admin);
    const bad = [
      ["  ", "Hi", null],
      ["x".repeat(41), "Hi", null],
      ["Limits", " ", null],
      ["Limits", "x".repeat(1001), null],
      ["Limits", "Hi", "x".repeat(301)],
    ];
    for (const [name, message, notice] of bad) {
      expect(await outcome(db, save, [null, name, message, notice, []])).toBe("P0001");
    }
  });

  test("duplicate name ignoring case and spaces", async () => {
    await actAs(db, admin);
    expect(await outcome(db, save, [null, "  marking", "Hi", null, []])).toBe("P0001");
  });

  test("unknown role", async () => {
    await actAs(db, admin);
    expect(await outcome(db, save, [null, "Unknown role", "Hi", null, [randomUUID()]])).toBe("P0001");
  });

  test("unknown id", async () => {
    await actAs(db, admin);
    expect(await outcome(db, save, [randomUUID(), "Ghost", "Hi", null, []])).toBe("P0001");
  });

  test("deleting a role removes it from labels", async () => {
    await asOwner(db);
    await q("delete from public.roles where id = $1", [roleB]);
    expect(await roles(label)).toEqual([]);
    expect(await q("select 1 from public.library_labels where id = $1", [label])).toHaveLength(1);
  });

  test("members can't read labels, admins can", async () => {
    await actAs(db, member);
    expect((await q("select count(*)::int as n from public.library_labels"))[0].n).toBe(0);
    await actAs(db, admin);
    expect((await q("select count(*)::int as n from public.library_labels"))[0].n).toBeGreaterThanOrEqual(1);
  });

  test("delete removes the label", async () => {
    await actAs(db, admin);
    await q("select public.delete_library_label($1)", [label]);
    await asOwner(db);
    expect(await q("select 1 from public.library_labels where id = $1", [label])).toHaveLength(0);
  });

  test("seed exists and running the migration again changes nothing", async () => {
    await asOwner(db);
    const seeded = await q("select name, notice from public.library_labels where name in ('Print', 'LMS') order by name");
    expect(seeded).toEqual([
      { name: "LMS", notice: "Download it and add it to the LMS." },
      { name: "Print", notice: "Download it and send it for printing." },
    ]);
    const count = async () => (await q("select count(*)::int as n from public.library_labels"))[0].n;
    const before = await count();
    await db.query(readFileSync(MIGRATION, "utf8"));
    expect(await count()).toBe(before);
  });
});
