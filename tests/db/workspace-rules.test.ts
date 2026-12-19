// Automation rules: main admins only, notices and tasks only, one result per event and action,
// a failure never stops the work that started it, and the preview never writes.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { actAs, asOwner, createBatch, createPerson, outcome, session, type Actor } from "./helpers";

let db: pg.Client;
let boss: Actor;
let boss2: Actor;
let editor: Actor;
let member: Actor;
let helper = "";
let helper2 = "";
let roleId = "";
let classId = "";

const id = (a: Actor) => (a as { id: string }).id;
const user = (uid: string): Actor => ({ kind: "user", id: uid, aal: "aal2" });
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const own = async (sql: string, params: unknown[] = []) => {
  await asOwner(db);
  return q(sql, params);
};

type Action = Record<string, unknown>;
const tell = (extra: Action = {}): Action => ({ kind: "notify", title: "Please look", role_id: roleId, ...extra });
const give = (extra: Action = {}): Action => ({
  kind: "task",
  title: "Unblock",
  user_id: helper,
  due_days: 1,
  ...extra,
});
const SAVE = "select public.save_automation($1, $2, $3, $4, $5::jsonb, $6::jsonb) as id";
const args = (
  trigger: string,
  condition: object,
  actions: Action[],
  rule: string | null = null,
  version: number | null = null,
) => [rule, version, "Test rule", trigger, JSON.stringify(condition), JSON.stringify(actions)];

async function rule(trigger: string, condition: object, actions: Action[], on = true): Promise<string> {
  await actAs(db, boss);
  const [r] = await q(SAVE, args(trigger, condition, actions));
  if (on) await q("select public.set_automation_state($1, 1, 'active')", [r.id]);
  return r.id;
}
const stop = async (r: string) => own("update public.automations set state = 'archived' where id = $1", [r]);
const runs = (r: string) =>
  own(
    "select id, version, step, state, told, task_id, error, attempts from public.automation_runs where automation_id = $1 order by created_at, step",
    [r],
  );
const notices = (uid: string) =>
  own(
    "select title, body, link from public.notifications where user_id = $1 and kind = 'automation.notice' order by id",
    [uid],
  );

/** The member gets a task from the boss and says they are blocked on it. */
async function blocker(title: string, category = "missing_info"): Promise<string> {
  const [t] = await own(
    "insert into public.tasks (title, assignee_id, role_id, created_by) values ($1, $2, $3, $4) returning id",
    [title, id(member), roleId, id(boss2)],
  );
  await actAs(db, member);
  return (
    await q("select public.raise_work_issue('task', $1, 'blocker', $2, 'normal', 'private note') as id", [
      t.id,
      category,
    ])
  )[0].id;
}

beforeAll(async () => {
  db = await session();
  boss = user(await createPerson(db, { mainAdmin: true, name: "Boss One" }));
  boss2 = user(await createPerson(db, { mainAdmin: true, name: "Boss Two" }));
  editor = user(await createPerson(db, { admin: true }));
  member = user(await createPerson(db, { name: "Mia Member" }));
  helper = await createPerson(db, { name: "Hana Helper" });
  helper2 = await createPerson(db, { name: "Hugo Helper" });
  const [section] = await own("insert into public.sections (name) values ('Rules test') returning id");
  roleId = (
    await q("insert into public.roles (section_id, name) values ($1, 'Rules helper') returning id", [section.id])
  )[0].id;
  // The member and boss two have the role too: the one who did it and the one told anyway.
  for (const u of [helper, helper2, id(member), id(boss2)]) {
    await q("insert into public.member_roles (user_id, role_id) values ($1, $2)", [u, roleId]);
  }
  const batch = await createBatch(db);
  classId = (
    await own("insert into public.fee_classes (batch_id, name) values ($1, 'Rules class') returning id", [batch])
  )[0].id;
});
afterAll(() => db.end());

describe("making rules", () => {
  test("only main admins save, preview, turn on, retry or read rules", async () => {
    const r = await rule("blocker.raised", {}, [tell()], false);
    for (const who of [editor, member, { ...boss, aal: "aal1" } as Actor]) {
      await actAs(db, who);
      expect(await outcome(db, SAVE, args("blocker.raised", {}, [tell()]))).toBe("42501");
      expect(
        await outcome(db, "select * from public.preview_automation('blocker.raised', '{}', $1::jsonb)", [
          JSON.stringify([tell()]),
        ]),
      ).toBe("42501");
      expect(await outcome(db, "select public.set_automation_state($1, 1, 'active')", [r])).toBe("42501");
      expect(await outcome(db, "select public.retry_automation_run($1)", [r])).toBe("42501");
      expect(await q("select id from public.automations")).toEqual([]);
      expect(await q("select version from public.automation_versions")).toEqual([]);
      expect(await q("select id from public.automation_runs")).toEqual([]);
    }
  });

  test("no direct writes, and the inner functions can't be called", async () => {
    await actAs(db, boss);
    expect(await outcome(db, "insert into public.automations (state) values ('active')")).toBe("42501");
    expect(await outcome(db, "update public.automation_runs set state = 'done'")).toBe("42501");
    expect(await outcome(db, "truncate public.automation_runs")).toBe("42501");
    expect(await outcome(db, "select public.automation_attempt(gen_random_uuid())")).toBe("42501");
    expect(await outcome(db, "select * from public.automation_events('blocker.raised', '-infinity')")).toBe("42501");
    await actAs(db, { kind: "anon" });
    expect(await outcome(db, "select * from public.automations")).toBe("42501");
    expect(await outcome(db, SAVE, args("blocker.raised", {}, [tell()]))).toBe("42501");
  });

  test("forbidden actions, extra fields and wrong filters are refused", async () => {
    await actAs(db, boss);
    const bad: [string, object, Action[]][] = [
      ["blocker.raised", {}, [{ kind: "payment", title: "Pay them", user_id: helper }]],
      ["blocker.raised", {}, [tell({ url: "https://example.test" })]],
      ["blocker.raised", {}, [tell({ user_id: helper })]],
      ["blocker.raised", {}, [give({ due_days: 90 })]],
      ["blocker.raised", {}, [give({ user_id: "not-an-id" })]],
      ["blocker.raised", {}, []],
      ["blocker.raised", {}, [tell(), tell(), tell(), tell()]],
      ["blocker.raised", { medium: "si" }, [tell()]],
      ["blocker.raised", { category: "accuracy" }, [tell()]],
      ["library.final", { medium: "ta" }, [tell()]],
      ["session.published", { class_id: helper }, [tell()]],
      ["member.deleted", {}, [tell()]],
    ];
    for (const [trigger, condition, actions] of bad)
      expect(await outcome(db, SAVE, args(trigger, condition, actions))).toBe("P0001");
  });

  test("a change makes a new draft, and an old version is refused", async () => {
    const r = await rule("blocker.raised", {}, [tell()]);
    await actAs(db, boss2);
    await q(SAVE, args("blocker.raised", {}, [give()], r, 1));
    expect((await own("select state, version, owner_id from public.automations where id = $1", [r]))[0]).toEqual({
      state: "draft",
      version: 2,
      owner_id: id(boss2),
    });
    await actAs(db, boss);
    expect(await outcome(db, SAVE, args("blocker.raised", {}, [tell()], r, 1))).toBe("40001");
    expect(await outcome(db, "select public.set_automation_state($1, 1, 'active')", [r])).toBe("40001");
  });
});

describe("running rules", () => {
  test("a draft does nothing, an active rule tells the role once and gives one task", async () => {
    const draft = await rule("blocker.raised", {}, [tell()], false);
    const r = await rule("blocker.raised", { category: "file_problem" }, [tell(), give()]);
    const before = (await notices(helper)).length;
    await blocker("Wrong category", "tools");
    expect(await runs(r)).toEqual([]);
    await blocker("Type set paper 4", "file_problem");

    expect(await runs(draft)).toEqual([]);
    const done = await runs(r);
    expect(done.map((x) => [x.step, x.state, x.told])).toEqual([
      [1, "done", 2],
      [2, "done", 0],
    ]);
    const mine = (await notices(helper)).slice(before);
    expect(mine).toHaveLength(1);
    expect(mine[0].title).toBe("Please look: Type set paper 4");
    expect(mine[0].body).not.toContain("private note");
    // Helpers can't open the Tasks board, so the notice has no link to it.
    expect(mine[0].link).toBeNull();
    // The one who raised it, and the one the app already told, get nothing extra.
    expect(await notices(id(member))).toEqual([]);
    expect(await notices(id(boss2))).toEqual([]);

    const [task] = await own(
      "select title, assignee_id, created_by, status, due_date = (now() at time zone 'Asia/Colombo')::date + 1 as due from public.tasks where id = $1",
      [done[1].task_id],
    );
    expect(task).toEqual({
      title: "Unblock: Type set paper 4",
      assignee_id: helper,
      created_by: id(boss),
      status: "open",
      due: true,
    });
    await stop(r);
  });

  test("the same event twice gives one result, also after the rule is edited", async () => {
    const r = await rule("session.published", { class_id: classId }, [tell(), give()]);
    const [s] = await own(
      "insert into public.class_sessions (class_id, mode, starts_at, ends_at) values ($1, 'online', now() + interval '2 days', now() + interval '2 days 3 hours') returning id",
      [classId],
    );
    const publish = async () => {
      await own("update public.class_sessions set state = 'draft' where id = $1", [s.id]);
      await own("update public.class_sessions set state = 'published' where id = $1", [s.id]);
    };
    await publish();
    await publish();
    expect((await runs(r)).map((x) => x.state)).toEqual(["done", "done"]);

    await actAs(db, boss);
    await q(SAVE, args("session.published", { class_id: classId }, [tell(), give()], r, 1));
    await q("select public.set_automation_state($1, 2, 'active')", [r]);
    await publish();
    expect(await runs(r)).toHaveLength(2);

    // Moved to another day and published again: that is news.
    await own(
      "update public.class_sessions set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = $1",
      [s.id],
    );
    await publish();
    expect(await runs(r)).toHaveLength(4);
    await stop(r);
  });

  test("a final library paper matches its medium, and each new file counts once", async () => {
    const r = await rule("library.final", { medium: "si" }, [tell()]);
    const [p] = await own("insert into public.papers (title, created_by) values ('Rules paper', $1) returning id", [
      id(boss),
    ]);
    const file = async (stage: string, version: number) =>
      (
        await own(
          `insert into public.paper_files (paper_id, stage, version, storage_path, file_name, size_bytes, uploaded_by)
           values ($1, $2, $3, $4, 'x.pdf', 10, $5) returning id`,
          [p.id, stage, version, `${p.id}/${stage}/v${version}.pdf`, id(boss)],
        )
      )[0].id as string;
    const [a, b, en] = [await file("typeset_si", 1), await file("typeset_si", 2), await file("typeset_en", 1)];
    const choose = (medium: string, f: string) =>
      own(
        `insert into public.paper_library_files (paper_id, medium, file_id, chosen_by) values ($1, $2, $3, $4)
         on conflict (paper_id, medium) do update set file_id = excluded.file_id`,
        [p.id, medium, f, id(boss)],
      );
    await choose("en", en);
    expect(await runs(r)).toEqual([]);
    await choose("si", a);
    await choose("si", b);
    await choose("si", a);
    expect((await runs(r)).map((x) => x.state)).toEqual(["done", "done"]);
    await stop(r);
  });

  test("a paper blocker links the paper only for people who can open it", async () => {
    const r = await rule("blocker.raised", {}, [tell()]);
    const [p] = await own("insert into public.papers (title, created_by) values ('Stuck paper', $1) returning id", [
      id(boss),
    ]);
    const [s] = await own(
      "insert into public.paper_stages (paper_id, stage, position, owner_id, status) values ($1, 'typeset_si', 1, $2, 'in_progress') returning id",
      [p.id, id(member)],
    );
    await own(
      "insert into public.paper_stages (paper_id, stage, position, owner_id) values ($1, 'typeset_en', 2, $2)",
      [p.id, helper2],
    );
    await own(
      "insert into public.work_issues (stage_id, kind, category, raised_by) values ($1, 'blocker', 'tools', $2)",
      [s.id, id(member)],
    );
    expect((await notices(helper)).at(-1)).toMatchObject({ title: "Please look: Stuck paper", link: null });
    expect((await notices(helper2)).at(-1)).toMatchObject({
      title: "Please look: Stuck paper",
      link: `/papers/${p.id}`,
    });
    await stop(r);
  });

  test("an inactive rule owner fails the run but not the work, and a retry makes one result", async () => {
    const r = await rule("blocker.raised", {}, [give()]);
    await own("update public.profiles set is_active = false where id = $1", [id(boss)]);
    const issue = await blocker("Owner gone");
    expect((await own("select state from public.work_issues where id = $1", [issue]))[0].state).toBe("open");
    let [run] = await runs(r);
    expect(run).toMatchObject({ state: "failed", attempts: 1, task_id: null });

    // A retry that fails again stays failed.
    await actAs(db, boss2);
    expect((await q("select public.retry_automation_run($1) as s", [run.id]))[0].s).toBe("failed");
    [run] = await runs(r);
    expect(run).toMatchObject({ state: "failed", attempts: 2 });

    // Paused, the failed run waits. Turned on by someone else, they own it and it works.
    await actAs(db, boss2);
    await q("select public.set_automation_state($1, 1, 'paused')", [r]);
    expect(await outcome(db, "select public.retry_automation_run($1)", [run.id])).toBe("P0001");
    await blocker("While paused");
    expect(await runs(r)).toHaveLength(1);
    await actAs(db, boss2);
    await q("select public.set_automation_state($1, 1, 'active')", [r]);
    expect((await q("select public.retry_automation_run($1) as s", [run.id]))[0].s).toBe("done");
    expect(await outcome(db, "select public.retry_automation_run($1)", [run.id])).toBe("P0001");
    expect(await own("select 1 from public.tasks where title = 'Unblock: Owner gone'")).toHaveLength(1);
    await own("update public.profiles set is_active = true where id = $1", [id(boss)]);
    await stop(r);
  });

  test("a run from an older version can't be retried", async () => {
    const r = await rule("blocker.raised", {}, [give({ user_id: helper2 })]);
    await own("update public.profiles set is_active = false where id = $1", [helper2]);
    await blocker("Member gone");
    const [run] = await runs(r);
    expect(run.error).toBe("The member is no longer active.");
    await own("update public.profiles set is_active = true where id = $1", [helper2]);
    await actAs(db, boss);
    await q(SAVE, args("blocker.raised", {}, [give()], r, 1));
    await q("select public.set_automation_state($1, 2, 'active')", [r]);
    expect(await outcome(db, "select public.retry_automation_run($1)", [run.id])).toBe("P0001");
    await stop(r);
  });

  test("what a rule causes never sets off a rule", async () => {
    const r = await rule("blocker.raised", {}, [give()]);
    // Stand-in for any future link between a task and a blocker: each rule task raises one itself.
    await own(`create function public.test_chain() returns trigger language plpgsql security definer set search_path = '' as $$
      begin insert into public.work_issues (task_id, kind, category) values (new.id, 'blocker', 'other'); return null; end $$`);
    await own(
      "create trigger test_chain after insert on public.tasks for each row when (new.title like 'Unblock:%') execute function public.test_chain()",
    );
    try {
      await blocker("Chain start");
      expect((await runs(r)).map((x) => x.state)).toEqual(["done"]);
    } finally {
      await own("drop function public.test_chain() cascade");
      await stop(r);
    }
  });

  test("the preview shows the same effects and writes nothing", async () => {
    await blocker("Preview me", "waiting_on_someone");
    const count = async () =>
      (
        await own(
          "select (select count(*) from public.notifications) + (select count(*) from public.tasks) + (select count(*) from public.automation_runs) as n",
        )
      )[0].n;
    const before = await count();
    await actAs(db, boss);
    const rows = await q("select * from public.preview_automation('blocker.raised', $1::jsonb, $2::jsonb)", [
      JSON.stringify({ category: "waiting_on_someone", role_id: roleId }),
      JSON.stringify([tell(), give()]),
    ]);
    expect(rows.map((x) => [x.kind, x.title, x.people])).toEqual([
      ["notify", "Please look: Preview me", ["Hana Helper", "Hugo Helper"]],
      ["task", "Unblock: Preview me", ["Hana Helper"]],
    ]);
    expect(await count()).toBe(before);
  });
});
