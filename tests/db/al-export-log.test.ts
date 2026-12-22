// A/L Results: each workbook export leaves one line in the activity log.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270210000120_al_export_log.sql";
const EXPORT = "select public.al_results_log_export($1, $2, $3)";
type Person = Actor & { id: string };

let db: pg.Client;
let editor: Person;
let viewer: Person;
let helper: Person;
let batch = "";

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal1",
});
const logged = async (who: Person) => {
  await asOwner(db);
  return q(
    "select summary, details from public.activity_log where action = 'al_results.export' and entity_id = $1 and actor_id = $2",
    [batch, who.id],
  );
};

beforeAll(async () => {
  db = await session();
  editor = await person({ pageAccess: { al_results: "edit" }, name: "Editor Example" });
  viewer = await person({ pageAccess: { al_results: "view" }, name: "Viewer Example" });
  helper = await person({ name: "Helper Example" });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2038, 'Export 2038') returning id"))[0].id;
  await q("insert into public.al_helpers (campaign_id, user_id) values ($1, $2)", [batch, helper.id]);
});

afterAll(async () => {
  await db.end();
});

describe("A/L Results export log", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("records an editor's export with contact details", async () => {
    await actAs(db, editor);
    await q(EXPORT, [batch, 1200, true]);
    expect(await logged(editor)).toEqual([
      { summary: "Exported 1200 A/L students from Export 2038 with contact details", details: { students: 1200, contacts: true } },
    ]);
  });

  test("a viewer can export without contact details only", async () => {
    await actAs(db, viewer);
    await q(EXPORT, [batch, 1, false]);
    expect(await outcome(db, EXPORT, [batch, 1, true])).toContain("42501");
    expect(await logged(viewer)).toEqual([
      { summary: "Exported 1 A/L student from Export 2038 without contact details", details: { students: 1, contacts: false } },
    ]);
  });

  test("helpers and visitors can't", async () => {
    await actAs(db, helper);
    expect(await outcome(db, EXPORT, [batch, 1, false])).toContain("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, EXPORT, [batch, 1, false])).toContain("42501");
    expect(await logged(helper)).toEqual([]);
  });

  test("a batch that isn't there is refused", async () => {
    await actAs(db, editor);
    expect(await outcome(db, EXPORT, ["00000000-0000-4000-8000-000000000000", 1, false])).toContain("P0002");
  });
});
