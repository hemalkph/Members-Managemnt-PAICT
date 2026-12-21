// Guides: only editors write, members read only what is published for their roles, search never
// shows a draft, an archived version or a guide for another role, and a revision leaves the
// published version readable until it replaces it.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let editor: Actor;
let marker: Actor;
let designer: Actor;
let markerRole = "";

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

const save = async (guide: string | null, title: string, roles: string[] = [], body = "Steps") => {
  await actAs(db, editor);
  return (
    await q("select public.save_guide_draft($1, $2, $3, '{}', $4::uuid[], '[]'::jsonb) as id", [
      guide,
      title,
      body,
      roles,
    ])
  )[0].id as string;
};
const publish = async (guide: string) => {
  await actAs(db, editor);
  await q("select public.publish_guide($1)", [guide]);
};
const search = async (who: Actor, text: string) => {
  await actAs(db, who);
  return (await q("select title from public.search_guides($1)", [text])).map((r) => r.title as string).sort();
};

beforeAll(async () => {
  db = await session();
  editor = { kind: "user", id: await createPerson(db, { pageAccess: { guides: "edit" } }), aal: "aal2" };
  marker = { kind: "user", id: await createPerson(db), aal: "aal1" };
  designer = { kind: "user", id: await createPerson(db), aal: "aal1" };
  await asOwner(db);
  const section = (await q("insert into public.sections (name) values ('Guides test') returning id"))[0].id;
  markerRole = (
    await q("insert into public.roles (section_id, name) values ($1, 'Guide marker') returning id", [section])
  )[0].id;
  const designRole = (
    await q("insert into public.roles (section_id, name) values ($1, 'Guide designer') returning id", [section])
  )[0].id;
  await q("insert into public.member_roles (user_id, role_id) values ($1, $2), ($3, $4)", [
    id(marker),
    markerRole,
    id(designer),
    designRole,
  ]);
});
afterAll(() => db.end());

describe("guides", () => {
  test("a draft is for editors only, and members find it once it is published", async () => {
    const g = await save(null, "Packing tutes");
    expect(await search(marker, "packing")).toEqual([]);
    await actAs(db, marker);
    expect(await q("select * from public.guide_versions where guide_id = $1", [g])).toEqual([]);
    await publish(g);
    expect(await search(marker, "packing")).toEqual(["Packing tutes"]);
  });

  test("a guide for one role is not found, even by its title, by anyone else", async () => {
    const g = await save(null, "Marking scheme rules", [markerRole]);
    await publish(g);
    expect(await search(marker, "marking scheme")).toEqual(["Marking scheme rules"]);
    expect(await search(designer, "marking scheme")).toEqual([]);
    expect(await search(designer, "")).not.toContain("Marking scheme rules");
  });

  test("Sinhala and English titles are both found", async () => {
    await publish(await save(null, "ප්‍රශ්න පත්‍ර සකස් කිරීම"));
    await publish(await save(null, "Paper set up"));
    expect(await search(designer, "ප්‍රශ්න")).toEqual(["ප්‍රශ්න පත්‍ර සකස් කිරීම"]);
    expect(await search(designer, "paper SET")).toEqual(["Paper set up"]);
  });

  test("a revision leaves the published version readable until it is published", async () => {
    const g = await save(null, "Uploading to the LMS");
    await publish(g);
    await save(g, "Uploading to the LMS, new steps");
    expect(await search(marker, "uploading")).toEqual(["Uploading to the LMS"]);
    await publish(g);
    expect(await search(marker, "uploading")).toEqual(["Uploading to the LMS, new steps"]);
    await asOwner(db);
    expect(
      (await q("select version, status from public.guide_versions where guide_id = $1 order by version", [g])).map(
        (r) => `${r.version}:${r.status}`,
      ),
    ).toEqual(["1:superseded", "2:published"]);
  });

  test("an archived guide leaves search", async () => {
    const g = await save(null, "Old printing steps");
    await publish(g);
    await actAs(db, editor);
    await q("select public.archive_guide($1)", [g]);
    expect(await search(marker, "printing")).toEqual([]);
  });

  test("only guide editors write, and nobody signed out reads", async () => {
    await actAs(db, marker);
    expect(await outcome(db, "select public.save_guide_draft(null, 'Mine', '', '{}', '{}', '[]'::jsonb)")).toBe(
      "42501",
    );
    expect(
      await outcome(
        db,
        "insert into public.guide_versions (guide_id, version, title) values (gen_random_uuid(), 1, 'x')",
      ),
    ).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.search_guides('')")).toBe("42501");
    expect(await outcome(db, "select * from public.guide_versions")).toBe("42501");
  });

  test("a link must be https", async () => {
    await actAs(db, editor);
    expect(
      await outcome(db, "select public.save_guide_draft(null, 'Links', '', '{}', '{}', $1::jsonb)", [
        JSON.stringify([{ label: "Template", url: "http://example.test/x" }]),
      ]),
    ).toBe("P0001");
  });
});
