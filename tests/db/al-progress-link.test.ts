// A/L Results progress link: a secret link per batch that shows its progress without a login.
// Editors turn it on, replace it or turn it off; anyone with the link reads the batch with
// every contact detail blanked; an old or turned-off link reads nothing.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, outcome, session, type Actor } from "./helpers";

const MIGRATION = "supabase/migrations/20270207000117_al_progress_link.sql";
type Person = Actor & { id: string };

let db: pg.Client;
let editor: Person;
let helper: Person;
let batch = "";
const anon: Actor = { kind: "anon" };
const ALLOWED = [
  "id", "campaign_id", "full_name", "district", "school", "institute", "shy_bucket", "nic_status",
  "enrollments", "live_sessions", "recordings_watched", "study_hours", "papers_written", "merged_count",
  "assigned_to", "assigned_at", "check_status", "result_source", "stream", "ict_grade", "subjects",
  "general_english_grade", "common_general_test", "z_score", "district_rank", "island_rank",
  "result_summary", "result_verified", "checked_by", "checked_at", "updated_at",
];

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const as = (who: Actor) => actAs(db, who);
const person = async (opts: Parameters<typeof createPerson>[1] = {}): Promise<Person> => ({
  kind: "user",
  id: await createPerson(db, opts),
  aal: "aal1",
});
const setLink = async (who: Actor, on: boolean) => {
  await as(who);
  return (await q("select public.al_progress_link_set($1, $2) as t", [batch, on]))[0].t as string | null;
};
const snapshot = async (token: string | null) => {
  await as(anon);
  return (await q("select public.al_progress_snapshot($1::uuid) as s", [token]))[0].s;
};

beforeAll(async () => {
  db = await session();
  editor = await person({ pageAccess: { al_results: "edit" }, name: "Editor Example" });
  helper = await person({ name: "Helper Example" });
  await asOwner(db);
  batch = (await q("insert into public.al_campaigns (exam_year, title) values (2035, 'Progress 2035') returning id"))[0].id;
  await q("insert into public.al_helpers (campaign_id, user_id) values ($1, $2)", [batch, helper.id]);
  for (const key of [990001, 990002]) {
    await q(
      `insert into public.al_students (campaign_id, student_key, full_name, email, nic, mobile, whatsapp, address,
         followup_notes, raw_result_paste, lms_student_index, date_of_birth, mobile_norm, whatsapp_norm,
         alternate_nics, alternate_emails)
       values ($1, $2, 'Student Example', $3, '200799000011', '0771234567', '0771234567', '1 Example Road',
         'Called once', 'Z-Score 1.2', 'LMS1', '2007-01-01', '94771234567', '94771234567',
         '{199900000000}', '{other@example.test}')`,
      [batch, `nic:${key}`, `s${key}@example.test`],
    );
  }
});
afterAll(async () => {
  await db.end();
});

describe("A/L Results progress link", () => {
  test("the migration runs twice", async () => {
    await asOwner(db);
    await db.query(readFileSync(MIGRATION, "utf8"));
    await db.query(readFileSync(MIGRATION, "utf8"));
  });

  test("an unknown or missing link reads nothing", async () => {
    expect(await snapshot(randomUUID())).toBeNull();
    expect(await snapshot(null)).toBeNull();
  });

  test("an editor turns it on and the link reads the batch without contact details", async () => {
    const token = await setLink(editor, true);
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    const s = await snapshot(token);
    expect(s.campaign).toMatchObject({ id: batch, title: "Progress 2035", exam_year: 2035 });
    expect(s.students).toHaveLength(2);
    for (const st of s.students) expect(st.full_name).toBe("Student Example");
    const text = JSON.stringify(s);
    expect(text).not.toContain("example.test");
    expect(text).not.toContain("0771234567");
    // student_key is built from the NIC, phone or email, so it must never leave either.
    expect(text).not.toContain("990001");
    expect(text).not.toContain("200799000011");
    // Only what the panels draw is sent: an allow list, so a new column never leaks.
    const allowed = new Set(ALLOWED);
    for (const st of s.students) expect(Object.keys(st).filter((k) => !allowed.has(k))).toEqual([]);
  });

  test("the team holds editors and this batch's helpers", async () => {
    const token = await setLink(editor, true);
    const team = (await snapshot(token)).team as { id: string; full_name: string; is_helper: boolean }[];
    expect(team.find((m) => m.id === editor.id)?.is_helper).toBe(false);
    expect(team.find((m) => m.id === helper.id)?.is_helper).toBe(true);
  });

  test("a new link turns the old one off", async () => {
    const first = await setLink(editor, true);
    const second = await setLink(editor, true);
    expect(second).not.toBe(first);
    expect(await snapshot(first)).toBeNull();
    expect((await snapshot(second)).students).toHaveLength(2);
  });

  test("turning it off stops the last link", async () => {
    const last = await setLink(editor, true);
    expect(await setLink(editor, false)).toBeNull();
    expect(await snapshot(last)).toBeNull();
  });

  test("helpers and visitors can't change the link", async () => {
    await as(helper);
    expect(await outcome(db, "select public.al_progress_link_set($1, true)", [batch])).toBe("42501");
    await as(anon);
    expect(await outcome(db, "select public.al_progress_link_set($1, true)", [batch])).toBe("42501");
  });

  describe("contact numbers", () => {
    const CONTACTS = "supabase/migrations/20270211000121_al_progress_contacts.sql";
    const students = async () => {
      await asOwner(db);
      return (await q("select id from public.al_students where campaign_id = $1 order by student_key", [batch])).map((r) => r.id as string);
    };
    const contact = async (token: string | null, student: string) => {
      await as(anon);
      return (await q("select public.al_progress_contact($1::uuid, $2::uuid) as c", [token, student]))[0]?.c ?? null;
    };
    const setContacts = async (who: Actor, on: boolean) => {
      await as(who);
      return outcome(db, "select public.al_progress_contacts_set($1, $2)", [batch, on]);
    };

    test("the migration runs twice", async () => {
      await asOwner(db);
      await db.query(readFileSync(CONTACTS, "utf8"));
      await db.query(readFileSync(CONTACTS, "utf8"));
    });

    test("they stay hidden until an editor turns them on, and only for the current link", async () => {
      const [student] = await students();
      const token = await setLink(editor, true);
      expect(await contact(token, student)).toBeNull();
      expect(await setContacts(editor, true)).toBe("ok");
      expect(await contact(token, student)).toEqual({ mobile: "94771234567", whatsapp: "94771234567" });
      expect(await contact(randomUUID(), student)).toBeNull();
      expect(await contact(null, student)).toBeNull();
      const next = await setLink(editor, true);
      expect(await contact(token, student)).toBeNull();
      expect(await setContacts(editor, false)).toBe("ok");
      expect(await contact(next, student)).toBeNull();
    });

    test("a student of another batch is never shown, and the full list never carries numbers", async () => {
      await asOwner(db);
      const other = (await q("insert into public.al_campaigns (exam_year, title) values (2039, 'Other 2039') returning id"))[0].id;
      const outsider = (
        await q(
          "insert into public.al_students (campaign_id, student_key, full_name, mobile) values ($1, 'nic:990003', 'Other Example', '0777654321') returning id",
          [other],
        )
      )[0].id;
      const token = await setLink(editor, true);
      await setContacts(editor, true);
      expect(await contact(token, outsider)).toBeNull();
      expect(JSON.stringify(await snapshot(token))).not.toContain("771234567");
      await setContacts(editor, false);
    });

    test("helpers and visitors can't turn them on", async () => {
      expect(await setContacts(helper, true)).toBe("42501");
      expect(await setContacts(anon, true)).toBe("42501");
    });
  });

  test("each change is logged", async () => {
    await asOwner(db);
    const rows = await q("select action from public.activity_log where entity_id = $1", [batch]);
    expect(rows.map((r) => r.action)).toContain("al_campaign.progress_link");
    expect(rows.map((r) => r.action)).toContain("al_campaign.progress_contacts");
  });
});
