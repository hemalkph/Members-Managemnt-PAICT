// Paper library final papers: when a medium's reviewer finishes, they pick its final
// paper from that medium's Type set and Review files. It shows in the library once
// that medium's Type set and Review are finished. Admins can't pick.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const BACKFILL = "supabase/migrations/20270107000086_library_approved_papers.sql";
const MIGRATION = "supabase/migrations/20270109000088_reviewer_final_papers.sql";
const STAGES = [
  ["create_si", 1], ["typeset_si", 2], ["convert", 3], ["typeset_en", 4], ["review_si", 5], ["review_en", 6], ["handover", 7],
] as const;

let db: pg.Client;
let admin = "";
const people: Record<string, Actor> = {};
let paper = "";
let siOnly = "";
const files: Record<string, string> = {};

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const user = (id: string): Actor => ({ kind: "user", id });

async function makePaper(title: string, opts: { medium?: string; createdAt?: string } = {}) {
  await asOwner(db);
  const [p] = await q(
    "insert into public.papers (title, created_by, medium, created_at) values ($1, $2, $3, coalesce($4::timestamptz, now())) returning id",
    [title, admin, opts.medium ?? "both", opts.createdAt ?? null],
  );
  for (const [stage, position] of STAGES) {
    await q("insert into public.paper_stages (paper_id, stage, position, status) values ($1, $2, $3, 'waiting')", [p.id, stage, position]);
  }
  return p.id as string;
}
async function addFile(paperId: string, stage: string, version: number, name: string, main = false) {
  await asOwner(db);
  const [f] = await q(
    `insert into public.paper_files (paper_id, stage, version, storage_path, file_name, size_bytes, uploaded_by, is_main)
     values ($1, $2, $3, $4, $5, 10, $6, $7) returning id`,
    [paperId, stage, version, `${paperId}/${stage}/v${version}.pdf`, name, admin, main],
  );
  return f.id as string;
}
async function stage(paperId: string, name: string, status: string, owner?: string | null) {
  await asOwner(db);
  await q(
    "update public.paper_stages set status = $3, owner_id = case when $5 then $4::uuid else owner_id end where paper_id = $1 and stage = $2",
    [paperId, name, status, owner ?? null, owner !== undefined],
  );
}
const finalize = (who: Actor, p: string, medium: string, file: string) =>
  actAs(db, who).then(() => outcome(db, "select public.finalize_library_paper($1, $2, $3)", [p, medium, file]));
const library = async (p: string) => {
  await actAs(db, people.member);
  return q("select stage, file_id from public.paper_library() where paper_id = $1 order by stage", [p]);
};
const memberSees = async (fileId: string) => {
  await actAs(db, people.member);
  return (await q("select 1 from public.paper_files where id = $1", [fileId])).length > 0;
};
const id = (a: Actor) => (a as { id: string }).id;
const rerun = async () => {
  await asOwner(db);
  await db.query(readFileSync(BACKFILL, "utf8"));
  await db.query(readFileSync(MIGRATION, "utf8"));
};

beforeAll(async () => {
  db = await session();
  admin = await createPerson(db, { mainAdmin: true });
  for (const name of ["typesetSi", "reviewSi", "typesetEn", "reviewEn", "handover", "member", "newReviewer"]) {
    people[name] = user(await createPerson(db, { name }));
  }
  paper = await makePaper("Final RFP 06 - MCQ");
  await stage(paper, "typeset_si", "done", id(people.typesetSi));
  await stage(paper, "review_si", "in_progress", id(people.reviewSi));
  await stage(paper, "typeset_en", "done", id(people.typesetEn));
  await stage(paper, "review_en", "in_progress", id(people.reviewEn));
  await stage(paper, "handover", "waiting", id(people.handover));
  files.typesetSi = await addFile(paper, "typeset_si", 1, "6 sm.pdf");
  files.sm = await addFile(paper, "typeset_si", 2, "6 sm final.pdf", true);
  files.reviewSi = await addFile(paper, "review_si", 1, "6 sm corrected.pdf", true);
  files.em = await addFile(paper, "review_en", 1, "6 EM final.pdf", true);
  files.handover = await addFile(paper, "handover", 1, "6 sm handover.pdf");

  siOnly = await makePaper("Final RFP 06 - Essay", { medium: "si" });
  await stage(siOnly, "typeset_si", "done", id(people.typesetSi));
  await stage(siOnly, "review_si", "skipped", id(people.reviewSi));
  files.siOnly = await addFile(siOnly, "typeset_si", 1, "essay sm final.pdf", true);
});
afterAll(() => db.end());

describe("reviewer's final papers", () => {
  test("nothing shows until the final paper is picked", async () => {
    expect(await library(paper)).toEqual([]);
    expect(await memberSees(files.sm)).toBe(false);
  });

  test("only that medium's reviewer can pick, not admins or the type setter", async () => {
    expect(await finalize(people.member, paper, "si", files.sm)).toBe("42501");
    expect(await finalize(people.typesetSi, paper, "si", files.sm)).toBe("42501");
    expect(await finalize(people.reviewEn, paper, "si", files.sm)).toBe("42501");
    expect(await finalize(people.handover, paper, "si", files.sm)).toBe("42501");
    expect(await finalize({ kind: "user", id: admin, aal: "aal2" }, paper, "si", files.sm)).toBe("42501");
  });

  test("the file must be that medium's Type set or Review file", async () => {
    expect(await finalize(people.reviewSi, paper, "si", files.handover)).toBe("P0001");
    expect(await finalize(people.reviewSi, paper, "si", files.em)).toBe("P0001");
    expect(await finalize(people.reviewSi, paper, "si", files.siOnly)).toBe("P0001");
  });

  test("a Sinhala-only paper has no English paper", async () => {
    expect(await finalize(people.typesetSi, siOnly, "en", files.siOnly)).toBe("P0001");
  });

  test("picked during the review, it shows once the review is done", async () => {
    expect(await finalize(people.reviewSi, paper, "si", files.sm)).toBe("ok");
    expect(await library(paper)).toEqual([]);
    expect(await memberSees(files.sm)).toBe(false);
    await stage(paper, "review_si", "done");
    expect(await library(paper)).toEqual([{ stage: "typeset_si", file_id: files.sm }]);
    expect(await memberSees(files.sm)).toBe(true);
    expect(await memberSees(files.typesetSi)).toBe(false);
    expect(await memberSees(files.reviewSi)).toBe(false);
  });

  test("storage follows the final paper only", async () => {
    await asOwner(db);
    await q("insert into storage.buckets (id, name) values ('papers', 'papers') on conflict do nothing");
    await q("insert into storage.objects (bucket_id, name) values ('papers', $1), ('papers', $2), ('papers', $3)", [
      `${paper}/typeset_si/v1.pdf`,
      `${paper}/typeset_si/v2.pdf`,
      `${paper}/review_si/v1.pdf`,
    ]);
    await actAs(db, people.member);
    const rows = await q("select name from storage.objects where bucket_id = 'papers' and name like $1 order by name", [`${paper}/%`]);
    expect(rows.map((r) => r.name)).toEqual([`${paper}/typeset_si/v2.pdf`]);
  });

  test("the reviewer can change the pick, and the library follows", async () => {
    expect(await finalize(people.reviewSi, paper, "si", files.reviewSi)).toBe("ok");
    expect(await library(paper)).toEqual([{ stage: "typeset_si", file_id: files.reviewSi }]);
    expect(await memberSees(files.sm)).toBe(false);
  });

  test("a new reviewer takes over the pick", async () => {
    await stage(paper, "review_si", "done", id(people.newReviewer));
    expect(await finalize(people.reviewSi, paper, "si", files.sm)).toBe("42501");
    expect(await finalize(people.newReviewer, paper, "si", files.sm)).toBe("ok");
  });

  test("English follows its own reviewer", async () => {
    expect(await finalize(people.reviewEn, paper, "en", files.em)).toBe("ok");
    await stage(paper, "review_en", "done");
    expect((await library(paper)).map((r) => r.stage)).toEqual(["typeset_en", "typeset_si"]);
  });

  test("a skipped review means the type setter picks", async () => {
    expect(await finalize(people.reviewSi, siOnly, "si", files.siOnly)).toBe("42501");
    expect(await finalize(people.typesetSi, siOnly, "si", files.siOnly)).toBe("ok");
    expect(await library(siOnly)).toEqual([{ stage: "typeset_si", file_id: files.siOnly }]);
  });

  test("a cancelled paper takes no pick and leaves the library", async () => {
    await asOwner(db);
    await q("update public.papers set status = 'cancelled' where id = $1", [siOnly]);
    expect(await finalize(people.typesetSi, siOnly, "si", files.siOnly)).toBe("P0001");
    expect(await library(siOnly)).toEqual([]);
  });

  test("old papers kept by the first run stay visible after this migration", async () => {
    const old = await makePaper("Old RFP 03 - MCQ", { createdAt: "2026-11-20" });
    const oldNoHandover = await makePaper("Old RFP 02 - MCQ", { createdAt: "2026-11-10" });
    for (const p of [old, oldNoHandover]) {
      for (const s of ["typeset_si", "review_si", "typeset_en", "review_en"]) await stage(p, s, "done");
    }
    const oldSm = await addFile(old, "handover", 1, "Full paper 3 sm final.pdf", true);
    const oldEm = await addFile(old, "handover", 2, "Full paper 3 EM final.pdf");
    const oldTypeset = await addFile(oldNoHandover, "typeset_si", 1, "Full paper 2.pdf", true);

    // As if 086 had never run: its backfill runs once, then this migration again.
    await asOwner(db);
    await q("update public.app_settings set library_choices_backfilled = false where id");
    await rerun();

    expect(await library(old)).toEqual([
      { stage: "typeset_en", file_id: oldEm },
      { stage: "typeset_si", file_id: oldSm },
    ]);
    expect(await library(oldNoHandover)).toEqual([{ stage: "typeset_si", file_id: oldTypeset }]);
    expect(await library(paper)).toHaveLength(2);
  });

  test("running it twice is safe and the old hand-over choice is gone", async () => {
    await rerun();
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    const fns = await q(
      "select proname from pg_proc where proname in ('set_library_file', 'approve_library_file', 'library_approvers', 'finalize_library_paper') order by proname",
    );
    expect(fns.map((f) => f.proname)).toEqual(["finalize_library_paper"]);
  });
});
