// Paper library notifications: everyone holding a library label's roles gets that
// label's notice, once per label, paper and language, when a medium's chosen paper
// is approved (or chosen, when the medium has no approvers). No "final PDF" notice.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session } from "./helpers";

let db: pg.Client;
let paper = "";
let admin = "";
let lms = "";
let coordinator = "";
let other = "";
let lmsRole = "";
let printRole = "";
let otherRole = "";
let printLabel = "";

const STAGES = [
  ["create_si", 1], ["typeset_si", 2], ["convert", 3], ["typeset_en", 4], ["review_si", 5], ["review_en", 6], ["handover", 7],
] as const;

const setStage = (stage: string, status: string, id = paper) =>
  db.query("update public.paper_stages set status = $3 where paper_id = $1 and stage = $2", [id, stage, status]);
const addFile = async (stage: string, version = 1, id = paper) =>
  (
    await db.query(
      `insert into public.paper_files (paper_id, stage, version, storage_path, file_name, size_bytes, uploaded_by)
       values ($1, $2, $3, $4, 'p.pdf', 10, $5) returning id`,
      [id, stage, version, `${id}/${stage}/v${version}.pdf`, admin],
    )
  ).rows[0].id as string;
const choose = async (medium: string, file: string, id = paper) => {
  await actAs(db, { kind: "user", id: admin, aal: "aal2" });
  await db.query("select public.set_library_file($1, $2, $3)", [id, medium, file]);
  await asOwner(db);
};
const newPaper = async (title: string) => {
  await asOwner(db);
  const id = (await db.query("insert into public.papers (title, created_by) values ($1, $2) returning id", [title, admin])).rows[0].id;
  for (const [stage, position] of STAGES) {
    await db.query("insert into public.paper_stages (paper_id, stage, position, status) values ($1, $2, $3, 'waiting')", [
      id, stage, position,
    ]);
  }
  await addFile("typeset_si", 1, id);
  return id as string;
};
/** Puts a new paper's Sinhala version in the library (no approvers, so choosing is enough). */
const sinhalaReady = async (title: string) => {
  const id = await newPaper(title);
  for (const s of ["create_si", "typeset_si", "review_si"]) await setStage(s, "done", id);
  await choose("si", await addFile("handover", 1, id), id);
  return id;
};
const saveLabel = async (id: string | null, name: string, notice: string, roles: string[]) => {
  await actAs(db, { kind: "user", id: admin, aal: "aal2" });
  const row = (await db.query("select public.save_library_label($1, $2, 'Hi {first_name}', $3, $4::uuid[]) as id", [id, name, notice, roles]))
    .rows[0];
  await asOwner(db);
  return row.id as string;
};
const inbox = async (user: string) =>
  (await db.query("select title, body from public.notifications where user_id = $1 and kind = 'library.new' order by id", [user])).rows;

beforeAll(async () => {
  db = await session();
  admin = await createPerson(db, { mainAdmin: true });
  lms = await createPerson(db);
  coordinator = await createPerson(db);
  other = await createPerson(db);
  await asOwner(db);
  const section = (await db.query("insert into public.sections (name) values ('Notify test') returning id")).rows[0].id;
  const role = async (name: string) =>
    (await db.query("insert into public.roles (section_id, name) values ($1, $2) returning id", [section, name])).rows[0].id;
  lmsRole = await role("LMS Admin (notify test)");
  printRole = await role("Physical Coordinator (notify test)");
  otherRole = await role("Typist (notify test)");
  await db.query("insert into public.member_roles (user_id, role_id) values ($1, $2), ($3, $4), ($5, $6)", [
    lms, lmsRole, coordinator, printRole, other, otherRole,
  ]);
  paper = (await db.query("insert into public.papers (title, created_by) values ('RFP 09 - MCQ', $1) returning id", [admin])).rows[0].id;
  for (const [stage, position] of STAGES) {
    await db.query("insert into public.paper_stages (paper_id, stage, position, status) values ($1, $2, $3, 'waiting')", [
      paper, stage, position,
    ]);
  }
  await addFile("typeset_si");
  await addFile("typeset_en");
  await saveLabel(null, "LMS (notify test)", "Download it and add it to the LMS.", [lmsRole]);
  printLabel = await saveLabel(null, "Print (notify test)", "Download it and send it for printing.", [printRole]);
});
afterAll(() => db.end());

describe("library notifications", () => {
  let handoverSi = "";
  let handoverEn = "";

  test("nothing while the reviews finish but no paper is chosen", async () => {
    for (const s of ["create_si", "typeset_si", "convert", "typeset_en", "review_si", "review_en", "handover"]) await setStage(s, "done");
    handoverSi = await addFile("handover", 1);
    handoverEn = await addFile("handover", 2);
    expect(await inbox(lms)).toEqual([]);
    expect(await inbox(coordinator)).toEqual([]);
  });

  test("Sinhala paper chosen (no approvers) → LMS and Print are told, with their own notice", async () => {
    await choose("si", handoverSi);
    expect(await inbox(lms)).toEqual([
      { title: "New in the paper library: RFP 09 - MCQ – Sinhala", body: "Download it and add it to the LMS." },
    ]);
    expect(await inbox(coordinator)).toEqual([
      { title: "New in the paper library: RFP 09 - MCQ – Sinhala", body: "Download it and send it for printing." },
    ]);
    expect(await inbox(other)).toEqual([]);
  });

  test("choosing another file and back doesn't send it twice", async () => {
    await choose("si", handoverEn);
    await choose("si", handoverSi);
    expect(await inbox(lms)).toHaveLength(1);
  });

  test("the English paper sends one more, and there is no final PDF notice", async () => {
    await choose("en", handoverEn);
    expect((await inbox(coordinator)).map((n) => n.title)).toEqual([
      "New in the paper library: RFP 09 - MCQ – Sinhala",
      "New in the paper library: RFP 09 - MCQ – English",
    ]);
    await addFile("handover", 3);
    expect(await inbox(lms)).toHaveLength(2);
  });

  test("with approvers, the notice goes out once, when the last approval lands", async () => {
    const typesetter = await createPerson(db);
    const reviewer = await createPerson(db);
    const id = await newPaper("Approvals notice - MCQ");
    await db.query("update public.paper_stages set status = 'done', owner_id = $2 where paper_id = $1 and stage = 'typeset_si'", [id, typesetter]);
    await db.query("update public.paper_stages set status = 'done', owner_id = $2 where paper_id = $1 and stage = 'review_si'", [id, reviewer]);
    await choose("si", await addFile("handover", 1, id), id);
    const told = async () => (await inbox(lms)).filter((n) => n.title.includes("Approvals notice")).length;
    expect(await told()).toBe(0);
    const approve = async (who: string) => {
      await actAs(db, { kind: "user", id: who });
      await db.query("select public.approve_library_file($1, 'si')", [id]);
      await asOwner(db);
    };
    await approve(typesetter);
    expect(await told()).toBe(0);
    await approve(reviewer);
    expect(await told()).toBe(1);
    await approve(typesetter);
    expect(await told()).toBe(1);
  });

  test("renaming a role still notifies", async () => {
    await db.query("update public.roles set name = 'Learning platform' where id = $1", [lmsRole]);
    await sinhalaReady("Rename test - MCQ");
    expect((await inbox(lms)).at(-1)).toEqual({
      title: "New in the paper library: Rename test - MCQ – Sinhala",
      body: "Download it and add it to the LMS.",
    });
  });

  test("a role in no label is not told", async () => {
    expect(await inbox(other)).toEqual([]);
  });

  test("a label with no notice sends nothing", async () => {
    await saveLabel(null, "WhatsApp only (notify test)", "", [otherRole]);
    await sinhalaReady("No notice test - MCQ");
    expect(await inbox(other)).toEqual([]);
  });

  test("two roles in one label → one notice", async () => {
    const section = (await db.query("select section_id from public.roles where id = $1", [printRole])).rows[0].section_id;
    const extra = (await db.query("insert into public.roles (section_id, name) values ($1, 'Binder (notify test)') returning id", [section]))
      .rows[0].id;
    await db.query("insert into public.member_roles (user_id, role_id) values ($1, $2)", [coordinator, extra]);
    await saveLabel(printLabel, "Print (notify test)", "Download it and send it for printing.", [printRole, extra]);
    await sinhalaReady("Two roles test - MCQ");
    const got = (await inbox(coordinator)).filter((n) => n.title.includes("Two roles test"));
    expect(got).toHaveLength(1);
  });

  test("two labels → one notice each", async () => {
    await db.query("insert into public.member_roles (user_id, role_id) values ($1, $2)", [coordinator, lmsRole]);
    await sinhalaReady("Two labels test - MCQ");
    const got = (await inbox(coordinator)).filter((n) => n.title.includes("Two labels test")).map((n) => n.body).sort();
    expect(got).toEqual(["Download it and add it to the LMS.", "Download it and send it for printing."]);
  });

  test("inactive member is not told", async () => {
    const sleeper = await createPerson(db, { active: false });
    await db.query("insert into public.member_roles (user_id, role_id) values ($1, $2)", [sleeper, printRole]);
    await sinhalaReady("Inactive test - MCQ");
    expect(await inbox(sleeper)).toEqual([]);
  });
});
