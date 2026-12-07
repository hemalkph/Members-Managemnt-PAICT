// Paper library: each language shows its final paper (the reviewer's pick) once
// that language's Type set and Review are finished; no hand-over row; marking
// schemes show once every marking-scheme step is finished.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";

let db: pg.Client;
let member: Actor;
let paper = "";
const handover: Record<string, string> = {};

const STAGES = [
  ["create_si", 1], ["typeset_si", 2], ["convert", 3], ["typeset_en", 4], ["review_si", 5], ["review_en", 6],
  ["handover", 7], ["scheme", 8], ["scheme_rewrite", 9], ["scheme_en", 10], ["mark", 11],
] as const;

const setStages = async (status: string, positions: number[]) => {
  await asOwner(db);
  await db.query("update public.paper_stages set status = $2 where paper_id = $1 and position = any($3::int[])", [
    paper,
    status,
    positions,
  ]);
};
const library = async () => {
  await actAs(db, member);
  return (await db.query("select stage, version from public.paper_library() where paper_id = $1 order by stage", [paper])).rows;
};
const canOpen = async (stage: string) => {
  await actAs(db, member);
  return (await db.query("select 1 from public.paper_files where paper_id = $1 and stage = $2", [paper, stage])).rows.length > 0;
};
const canOpenFile = async (id: string) => {
  await actAs(db, member);
  return (await db.query("select 1 from public.paper_files where id = $1", [id])).rows.length > 0;
};
// The reviewer's pick itself is covered in library-approvals.test.ts.
const choose = async (medium: string, file: string) => {
  await asOwner(db);
  await db.query(
    "insert into public.paper_library_files (paper_id, medium, file_id) values ($1, $2, $3) on conflict (paper_id, medium) do update set file_id = excluded.file_id",
    [paper, medium, file],
  );
};

beforeAll(async () => {
  db = await session();
  const adminId = await createPerson(db, { mainAdmin: true });
  member = { kind: "user", id: await createPerson(db), aal: "aal2" };
  await asOwner(db);
  paper = (await db.query("insert into public.papers (title, created_by) values ('Lib RFP 05', $1) returning id", [adminId])).rows[0].id;
  for (const [stage, position] of STAGES) {
    await db.query("insert into public.paper_stages (paper_id, stage, position, status) values ($1, $2, $3, 'waiting')", [
      paper,
      stage,
      position,
    ]);
  }
  for (const [stage, version] of [["typeset_si", 1], ["typeset_si", 2], ["typeset_en", 1], ["scheme", 1], ["scheme_en", 1]] as const) {
    await db.query(
      `insert into public.paper_files (paper_id, stage, version, storage_path, file_name, size_bytes, uploaded_by)
       values ($1, $2, $3, $4, 'p.pdf', 10, $5)`,
      [paper, stage, version, `${paper}/${stage}/v${version}.pdf`, adminId],
    );
  }
  for (const [medium, version, name] of [["si", 1, "5 sm final.pdf"], ["en", 2, "5 EM final.pdf"]] as const) {
    handover[medium] = (
      await db.query(
        `insert into public.paper_files (paper_id, stage, version, storage_path, file_name, size_bytes, uploaded_by)
         values ($1, 'handover', $2, $3, $4, 10, $5) returning id`,
        [paper, version, `${paper}/handover/v${version}.pdf`, name, adminId],
      )
    ).rows[0].id;
  }
});
afterAll(() => db.end());

describe("paper library", () => {
  test("nothing shows while no paper is chosen, even with the reviews done", async () => {
    await setStages("done", [1, 2, 3, 4, 5, 6, 7]);
    expect(await library()).toEqual([]);
    expect(await canOpen("typeset_si")).toBe(false);
    expect(await canOpen("handover")).toBe(false);
  });

  test("the Sinhala paper shows its final paper – it doesn't wait for English", async () => {
    await choose("si", handover.si);
    expect(await library()).toEqual([{ stage: "typeset_si", version: 1 }]);
    expect(await canOpenFile(handover.si)).toBe(true);
    expect(await canOpenFile(handover.en)).toBe(false);
    expect(await canOpen("typeset_si")).toBe(false);
  });

  test("the English paper follows its own choice; no hand-over row and no marking scheme yet", async () => {
    await choose("en", handover.en);
    expect(await library()).toEqual([
      { stage: "typeset_en", version: 2 },
      { stage: "typeset_si", version: 1 },
    ]);
    expect(await canOpen("scheme")).toBe(false);
  });

  test("marking schemes only once every scheme step is finished", async () => {
    await setStages("done", [8]);
    expect((await library()).map((r) => r.stage)).not.toContain("scheme");
    await setStages("skipped", [9]);
    await setStages("done", [10]);
    expect((await library()).map((r) => r.stage)).toEqual(["scheme", "scheme_en", "typeset_en", "typeset_si"]);
    expect(await canOpen("scheme_en")).toBe(true);
  });

  test("a cancelled paper leaves the library", async () => {
    await asOwner(db);
    await db.query("update public.papers set status = 'cancelled' where id = $1", [paper]);
    expect(await library()).toEqual([]);
    await asOwner(db);
    await db.query("update public.papers set status = 'in_progress' where id = $1", [paper]);
  });

  test("storage follows the same rule", async () => {
    await asOwner(db);
    await db.query("insert into storage.buckets (id, name) values ('papers', 'papers') on conflict do nothing");
    await db.query("insert into storage.objects (bucket_id, name) values ('papers', $1), ('papers', $2)", [
      `${paper}/typeset_si/v2.pdf`,
      `${paper}/handover/v1.pdf`,
    ]);
    await actAs(db, member);
    const rows = (await db.query("select name from storage.objects where bucket_id = 'papers' and name like $1 order by name", [`${paper}/%`])).rows;
    expect(rows.map((r) => r.name)).toEqual([`${paper}/handover/v1.pdf`]);
  });
});
