// Portfolio: a member reads only their own approved work and its files. Someone else's work,
// pending work and approvals reversed later never show.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createPerson, session, type Actor } from "./helpers";

let db: pg.Client;
let admin: Actor;
let ana: Actor;
let ben: Actor;
let role = "";

const id = (a: Actor) => (a as { id: string }).id;
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

async function work(who: Actor, title: string, status: "pending" | "approved") {
  await asOwner(db);
  const [row] = await q(
    `insert into public.submissions (user_id, role_id, work_month, title, quantity, date_done, status)
     values ($1, $2, date_trunc('month', current_date)::date, $3, 1, current_date, $4) returning id`,
    [id(who), role, title, status],
  );
  await q(
    "insert into public.submission_attachments (submission_id, user_id, storage_path, file_name, mime_type, size_bytes) values ($1, $2, $3, 'proof.pdf', 'application/pdf', 10)",
    [row.id, id(who), `${id(who)}/${row.id}.pdf`],
  );
  return row.id as string;
}
// What the portfolio asks for: the member's own approved work.
const portfolio = async (who: Actor) => {
  await actAs(db, who);
  return (
    await q(
      `select s.title, count(a.id)::int as files from public.submissions s
       left join public.submission_attachments a on a.submission_id = s.id
       where s.status = 'approved' group by s.title order by s.title`,
    )
  ).map((r) => `${r.title}:${r.files}`);
};

beforeAll(async () => {
  db = await session();
  admin = { kind: "user", id: await createPerson(db, { mainAdmin: true }), aal: "aal2" };
  ana = { kind: "user", id: await createPerson(db), aal: "aal1" };
  ben = { kind: "user", id: await createPerson(db), aal: "aal1" };
  await asOwner(db);
  const section = (await q("insert into public.sections (name) values ('Portfolio test') returning id"))[0].id;
  role = (await q("insert into public.roles (section_id, name) values ($1, 'Typesetter') returning id", [section]))[0]
    .id;
});
afterAll(() => db.end());

describe("portfolio", () => {
  test("only the member's own approved work and files, never pending work or someone else's", async () => {
    await work(ana, "Ana approved", "approved");
    await work(ana, "Ana pending", "pending");
    await work(ben, "Ben approved", "approved");
    expect(await portfolio(ana)).toEqual(["Ana approved:1"]);
    expect(await portfolio(ben)).toEqual(["Ben approved:1"]);
  });

  test("an approval reversed later leaves the portfolio", async () => {
    const sub = await work(ana, "Ana reversed", "approved");
    expect(await portfolio(ana)).toContain("Ana reversed:1");
    await actAs(db, admin);
    await q("update public.submissions set status = 'rejected', admin_comment = 'Wrong file' where id = $1", [sub]);
    expect(await portfolio(ana)).not.toContain("Ana reversed:1");
  });
});
