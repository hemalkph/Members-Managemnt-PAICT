import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { saveDatabase, saveFiles, withoutPassword } from "@/scripts/backup.mjs";
import { asOwner, createPerson, session } from "./helpers";

const folder = mkdtempSync(path.join(tmpdir(), "backup-"));
const file = path.join(folder, "copy.sql");
const copyUrl = (() => {
  const url = new URL(inject("dbUrl"));
  url.pathname = "/backup_copy";
  return url.href;
})();

const restore = (into: string) =>
  execFileSync(path.join(process.env.PG_BIN ?? "", "psql"), ["-Xq", "-d", into, "-f", file], { encoding: "utf8", stdio: "pipe" });

/** Every table of the app, plus logins, as one fingerprint each. */
async function fingerprints(client: pg.Client) {
  const { rows } = await client.query<{ name: string }>(
    "select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname = 'public' union select 'auth.users' order by 1",
  );
  const all: Record<string, string> = {};
  for (const { name } of rows) {
    const { rows: [r] } = await client.query(`select count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as print from ${name} t`);
    all[name] = r.print;
  }
  return all;
}

describe("backup", () => {
  let live: pg.Client;
  let copy: pg.Client;

  beforeAll(async () => {
    live = await session();
    const id = await createPerson(live, { name: "Nimal | \\ 'Perera'\nසිංහල" });
    await live.query("insert into public.notifications (user_id, kind, title, body) values ($1, 'task.done', 'Test', E'two\\nlines\\tand a tab')", [id]);
    saveDatabase(inject("dbUrl"), file, {});

    // A second database as a new project would be: every migration run, nobody in it.
    const admin = new URL(inject("dbUrl"));
    admin.pathname = "/template1";
    await live.end();
    const server = new pg.Client({ connectionString: admin.href });
    await server.connect();
    await server.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = 'postgres'");
    await server.query("create database backup_copy template postgres");
    await server.end();
    live = await session();
    copy = new pg.Client({ connectionString: copyUrl });
    await copy.connect();
    await copy.query("truncate auth.users cascade");
  });

  afterAll(async () => {
    await copy?.end();
    await live?.query("drop database if exists backup_copy");
    await live?.end();
    rmSync(folder, { recursive: true, force: true });
  });

  it("is readable only by its owner and leaves no half-written file", () => {
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(existsSync(`${file}.part`)).toBe(false);
  });

  it("brings back every row of every table", async () => {
    await asOwner(live);
    const before = await fingerprints(live);
    expect(await fingerprints(copy)).not.toEqual(before);
    restore(copyUrl);
    expect(await fingerprints(copy)).toEqual(before);
  });

  it("refuses a database that already has people", async () => {
    const before = await fingerprints(live);
    expect(() => restore(inject("dbUrl"))).toThrow(/already has people/);
    expect(await fingerprints(live)).toEqual(before);
  });
});

describe("uploaded files", () => {
  it("saves new and changed files, skips the rest, and says which ones it could not get", async () => {
    const stored: Record<string, string> = { "backup-test/a/one.txt": "first", "backup-test/two words.txt": "second" };
    const asked: string[] = [];
    const server = createServer((req, res) => {
      const name = decodeURIComponent(req.url!.replace("/storage/v1/object/", "").split("?")[0]);
      asked.push(name);
      res.writeHead(name in stored ? 200 : 404).end(stored[name]);
    });
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "made-up");
    vi.spyOn(console, "log").mockImplementation(() => {});

    const db = await session();
    const put = (name: string, size: number) =>
      db.query("insert into storage.objects (bucket_id, name, metadata) values ('backup-test', $1, $2)", [name, { size }]);
    await db.query("insert into storage.buckets (id, name) values ('backup-test', 'backup-test')");
    await put("a/one.txt", 5);
    await put("two words.txt", 6);
    const to = path.join(folder, "files");
    const save = () => saveFiles(inject("dbUrl"), to, {});
    const read = (name: string) => readFileSync(path.join(to, "backup-test", name), "utf8");
    try {
      await save();
      expect([read("a/one.txt"), read("two words.txt")]).toEqual(["first", "second"]);
      expect(asked).toHaveLength(2);

      await save();
      expect(asked).toHaveLength(2);

      // Same length, new content: only the time tells them apart.
      stored["backup-test/a/one.txt"] = "again";
      await db.query("update storage.objects set updated_at = now() + interval '1 hour' where name = 'a/one.txt'");
      await save();
      expect(read("a/one.txt")).toBe("again");
      expect(asked).toHaveLength(3);

      await put("gone.txt", 4);
      await put("../../outside.txt", 4);
      await expect(save()).rejects.toThrow(/2 files could not be saved/);
      expect(existsSync(path.join(folder, "outside.txt"))).toBe(false);
      expect(read("two words.txt")).toBe("second");
    } finally {
      await db.query("delete from storage.objects where bucket_id = 'backup-test'");
      await db.query("delete from storage.buckets where id = 'backup-test'");
      await db.end();
      server.close();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    }
  });
});

describe("the address", () => {
  it.each([
    "postgresql://postgres.abc:[YOUR-PASSWORD]@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres",
    "postgresql://postgres.abc:typed-by-mistake@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres",
  ])("is kept without its password", (address) => {
    expect(withoutPassword(address)).toBe("postgresql://postgres.abc@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres");
  });

  it("must be the session pooler", () => {
    expect(() => withoutPassword("postgresql://postgres.abc:[YOUR-PASSWORD]@x.pooler.supabase.com:6543/postgres")).toThrow(/Session pooler/);
    expect(() => withoutPassword("https://example.com")).toThrow(/not a database address/);
  });
});
