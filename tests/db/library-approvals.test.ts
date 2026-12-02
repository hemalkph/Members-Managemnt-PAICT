// Paper library approvals: a hand-over file is chosen as each medium's paper, and it
// shows in the library only once that medium's type setter and reviewer approve it.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270107000086_library_approved_papers.sql";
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
const choose = (who: Actor, p: string, medium: string, file: string | null) =>
  actAs(db, who).then(() => outcome(db, "select public.set_library_file($1, $2, $3)", [p, medium, file]));
const approve = (who: Actor, p: string, medium: string) =>
  actAs(db, who).then(() => outcome(db, "select public.approve_library_file($1, $2)", [p, medium]));
const library = async (p: string) => {
  await actAs(db, people.member);
  return q("select stage, file_id from public.paper_library() where paper_id = $1 order by stage", [p]);
};
const memberSees = async (fileId: string) => {
  await actAs(db, people.member);
  return (await q("select 1 from public.paper_files where id = $1", [fileId])).length > 0;
};
const approveNotices = async (who: string) => {
  await asOwner(db);
  return q("select title from public.notifications where user_id = $1 and kind = 'library.approve' order by id", [who]);
};

beforeAll(async () => {
  db = await session();
  admin = await createPerson(db, { mainAdmin: true });
  for (const name of ["typesetSi", "reviewSi", "typesetEn", "reviewEn", "handover", "member", "newReviewer"]) {
    people[name] = user(await createPerson(db, { name }));
  }
  paper = await makePaper("Approve RFP 06 - MCQ");
  const id = (a: Actor) => (a as { id: string }).id;
  await stage(paper, "typeset_si", "done", id(people.typesetSi));
  await stage(paper, "review_si", "done", id(people.reviewSi));
  await stage(paper, "typeset_en", "done", id(people.typesetEn));
  await stage(paper, "review_en", "done", id(people.reviewEn));
  await stage(paper, "handover", "in_progress", id(people.handover));
  files.typesetSi = await addFile(paper, "typeset_si", 1, "6 sm.pdf", true);
  files.sm = await addFile(paper, "handover", 1, "6 sm final.pdf", true);
  files.em = await addFile(paper, "handover", 2, "6 EM final.pdf");
  files.other = await addFile(paper, "handover", 3, "6 sm final v2.pdf");

  siOnly = await makePaper("Approve RFP 06 - Essay", { medium: "si" });
  await stage(siOnly, "typeset_si", "done", id(people.typesetSi));
  await stage(siOnly, "review_si", "done", id(people.typesetSi));
  await stage(siOnly, "handover", "in_progress", id(people.handover));
  files.siOnly = await addFile(siOnly, "handover", 1, "essay sm final.pdf", true);
});
afterAll(() => db.end());

describe("library approvals", () => {
  test("nothing shows until a file is chosen and approved", async () => {
    expect(await library(paper)).toEqual([]);
    expect(await memberSees(files.typesetSi)).toBe(false);
  });

  test("only the hand-over owner or a Papers editor can choose", async () => {
    expect(await choose(people.member, paper, "si", files.sm)).toBe("42501");
    expect(await choose(people.typesetSi, paper, "si", files.sm)).toBe("42501");
    expect(await choose({ kind: "user", id: admin, aal: "aal2" }, paper, "si", files.sm)).toBe("ok");
    expect(await choose(people.handover, paper, "si", files.sm)).toBe("ok");
  });

  test("the file must be one of the paper's hand-over files", async () => {
    expect(await choose(people.handover, paper, "si", files.typesetSi)).toBe("P0001");
    expect(await choose(people.handover, paper, "si", files.siOnly)).toBe("P0001");
  });

  test("a Sinhala-only paper has no English paper", async () => {
    expect(await choose(people.handover, siOnly, "en", files.siOnly)).toBe("P0001");
  });

  test("chosen but not approved stays hidden, and its approvers are asked", async () => {
    expect(await library(paper)).toEqual([]);
    expect(await memberSees(files.sm)).toBe(false);
    for (const who of [people.typesetSi, people.reviewSi]) {
      expect(await approveNotices((who as { id: string }).id)).toEqual([
        { title: "Approve the Sinhala paper of Approve RFP 06 - MCQ for the library" },
      ]);
    }
    expect(await approveNotices((people.typesetEn as { id: string }).id)).toEqual([]);
  });

  test("only that medium's approvers can approve", async () => {
    expect(await approve(people.member, paper, "si")).toBe("42501");
    expect(await approve(people.typesetEn, paper, "si")).toBe("42501");
    expect(await approve(people.typesetEn, paper, "en")).toBe("P0001"); // nothing chosen yet
  });

  test("both the type setter and the reviewer must approve", async () => {
    expect(await approve(people.typesetSi, paper, "si")).toBe("ok");
    expect(await library(paper)).toEqual([]);
    expect(await approve(people.reviewSi, paper, "si")).toBe("ok");
    expect(await library(paper)).toEqual([{ stage: "typeset_si", file_id: files.sm }]);
    expect(await memberSees(files.sm)).toBe(true);
    expect(await memberSees(files.em)).toBe(false);
    expect(await memberSees(files.other)).toBe(false);
  });

  test("storage follows the approved file only", async () => {
    await asOwner(db);
    await q("insert into storage.buckets (id, name) values ('papers', 'papers') on conflict do nothing");
    await q("insert into storage.objects (bucket_id, name) values ('papers', $1), ('papers', $2), ('papers', $3)", [
      `${paper}/handover/v1.pdf`,
      `${paper}/handover/v2.pdf`,
      `${paper}/typeset_si/v1.pdf`,
    ]);
    await actAs(db, people.member);
    const rows = await q("select name from storage.objects where bucket_id = 'papers' and name like $1 order by name", [`${paper}/%`]);
    expect(rows.map((r) => r.name)).toEqual([`${paper}/handover/v1.pdf`]);
  });

  test("choosing another file needs both approvals again", async () => {
    expect(await choose(people.handover, paper, "si", files.other)).toBe("ok");
    expect(await library(paper)).toEqual([]);
    expect(await approve(people.typesetSi, paper, "si")).toBe("ok");
    expect(await approve(people.reviewSi, paper, "si")).toBe("ok");
    expect(await library(paper)).toEqual([{ stage: "typeset_si", file_id: files.other }]);
    expect(await memberSees(files.sm)).toBe(false);
  });

  test("a new owner must approve; the old owner's approval stops counting", async () => {
    await stage(paper, "review_si", "done", (people.newReviewer as { id: string }).id);
    expect(await library(paper)).toEqual([]);
    expect(await approve(people.reviewSi, paper, "si")).toBe("42501");
    expect(await approve(people.newReviewer, paper, "si")).toBe("ok");
    expect(await library(paper)).toEqual([{ stage: "typeset_si", file_id: files.other }]);
  });

  test("a skipped review means the type setter alone", async () => {
    await stage(paper, "review_en", "skipped");
    expect(await choose(people.handover, paper, "en", files.em)).toBe("ok");
    expect(await approve(people.typesetEn, paper, "en")).toBe("ok");
    expect((await library(paper)).map((r) => r.stage)).toEqual(["typeset_en", "typeset_si"]);
  });

  test("one person owning both stages approves once", async () => {
    expect(await choose(people.handover, siOnly, "si", files.siOnly)).toBe("ok");
    expect(await approve(people.typesetSi, siOnly, "si")).toBe("ok");
    expect(await library(siOnly)).toEqual([{ stage: "typeset_si", file_id: files.siOnly }]);
  });

  test("clearing the choice takes it out of the library", async () => {
    expect(await choose(people.handover, siOnly, "si", null)).toBe("ok");
    expect(await library(siOnly)).toEqual([]);
  });

  test("the first run keeps reviewed papers visible, whatever their date", async () => {
    const old = await makePaper("Old RFP 03 - MCQ", { createdAt: "2026-11-20" });
    const oldNoHandover = await makePaper("Old RFP 02 - MCQ", { createdAt: "2026-11-10" });
    const lateReviewed = await makePaper("Late RFP 08 - MCQ", { createdAt: "2026-12-05" });
    for (const p of [old, oldNoHandover, lateReviewed]) {
      for (const s of ["typeset_si", "review_si", "typeset_en", "review_en"]) await stage(p, s, "done");
    }
    const oldSm = await addFile(old, "handover", 1, "Full paper 3 sm final.pdf", true);
    const oldEm = await addFile(old, "handover", 2, "Full paper 3 EM final.pdf");
    const oldTypeset = await addFile(oldNoHandover, "typeset_si", 1, "Full paper 2.pdf", true);
    const lateSm = await addFile(lateReviewed, "handover", 1, "Full paper 8 sm.pdf", true);

    // As if the migration had never run: the backfill runs once, on the first run.
    await asOwner(db);
    await q("update public.app_settings set library_choices_backfilled = false where id");
    await db.query(readFileSync(MIGRATION, "utf8"));

    expect(await library(old)).toEqual([
      { stage: "typeset_en", file_id: oldEm },
      { stage: "typeset_si", file_id: oldSm },
    ]);
    expect(await library(oldNoHandover)).toEqual([{ stage: "typeset_si", file_id: oldTypeset }]);
    expect(await library(lateReviewed)).toEqual([{ stage: "typeset_si", file_id: lateSm }]);
  });

  test("running it again approves nothing: a review finished since, or a cleared choice, needs approvals", async () => {
    const inReview = await makePaper("Review RFP 09 - MCQ", { createdAt: "2026-11-25" });
    await stage(inReview, "typeset_si", "done");
    await addFile(inReview, "handover", 1, "Full paper 9 sm.pdf", true);
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    expect(await library(inReview)).toEqual([]);

    await stage(inReview, "review_si", "done");
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    expect(await library(inReview)).toEqual([]);
  });
});
