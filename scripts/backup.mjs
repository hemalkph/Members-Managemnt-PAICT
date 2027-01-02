// Saves a copy of the live database and every uploaded file on this Mac.
//   npm run backup              save a copy now (asks for the connection the first time)
//   npm run backup -- --setup   enter the connection again, e.g. after a new database password
//
// The copies hold students' and members' personal data: keep them off this repository and shared drives.

import { execFileSync, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const FOLDER = path.join(homedir(), "PAICT-backups");
const KEYCHAIN = ["-a", "paict-backup", "-s", "PA ICT database backup"];

/** The password is kept apart, so the address is safe to store and show. */
export function withoutPassword(address) {
  const url = new URL(address.trim().replace(/:\[[^\]]*\]@/, "@"));
  url.password = "";
  if (!/^postgres(ql)?:$/.test(url.protocol) || !url.username) throw new Error("That is not a database address. It starts with postgresql://");
  if (url.port === "6543") throw new Error("That is the Transaction pooler. Copy the Session pooler address, which ends in 5432.");
  return url.href;
}

function postgres(tool, args, options) {
  const result = spawnSync(process.env.PG_BIN ? path.join(process.env.PG_BIN, tool) : tool, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  if (result.error?.code === "ENOENT") throw new Error(`${tool} is not installed. Run: brew install postgresql@17`);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${tool} failed.\n${result.stderr}`);
  return result.stdout;
}

const BEFORE = `-- Restore into a NEW project that has every migration and nobody in it. It refuses any other.
\\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from auth.users) then
    raise exception 'This database already has people in it. Restore into a new, empty project.';
  end if;
end $$;
set local session_replication_role = replica; -- load the rows as they were: no triggers, no order
do $$ begin
  execute (select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables where schemaname = 'public');
end $$;
`;

/** One file with every row of the app and everyone's login. Returns how many rows it holds. */
export function saveDatabase(address, file, env) {
  const part = `${file}.part`;
  const out = openSync(part, "w", 0o600);
  try {
    writeSync(out, BEFORE);
    postgres("pg_dump", ["--data-only", "-t", "public.*", "-t", "auth.users", "-t", "auth.identities", "-d", address], {
      env: { ...process.env, ...env },
      stdio: ["ignore", out, "pipe"],
    });
    writeSync(out, "\ncommit;\n");
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  } finally {
    closeSync(out);
  }
  let table = null;
  const rows = {};
  for (const line of readFileSync(part, "utf8").split("\n")) {
    if (table === null) {
      table = /^COPY (\S+) .*FROM stdin;$/.exec(line)?.[1] ?? null;
      if (table) rows[table] = 0;
    } else if (line === "\\.") table = null;
    else rows[table] += 1;
  }
  if (!rows["auth.users"] || !rows["public.profiles"]) throw new Error(`The copy has no people in it, so it is not a good backup. Look at ${part}`);
  renameSync(part, file);
  return Object.values(rows).reduce((sum, n) => sum + n, 0);
}

/** Uploaded files, downloading only the new and changed ones. Files deleted from the site stay in the copy. */
export async function saveFiles(address, folder, env) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new Error("Uploaded files were not saved: .env.local needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const sql = `select coalesce(json_agg(json_build_object('bucket', bucket_id, 'name', name,
    'size', (metadata->>'size')::bigint, 'at', extract(epoch from updated_at)::bigint)), '[]')
    from storage.objects where metadata is not null`;
  const files = JSON.parse(postgres("psql", ["-XAtq", "-d", address, "-c", sql], { env: { ...process.env, ...env } }));
  const { storage } = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const failed = [];
  let saved = 0;
  const queue = files.values();
  const worker = async () => {
    for (const { bucket, name, size, at } of queue) {
      const to = path.join(folder, bucket, name);
      if (!to.startsWith(path.join(folder, bucket) + path.sep)) {
        failed.push(`${bucket}/${name}`);
        continue;
      }
      const have = existsSync(to) && statSync(to);
      if (have && have.size === size && Math.floor(have.mtimeMs / 1000) === at) continue;
      const { data, error } = await storage.from(bucket).download(name);
      if (error || data.size !== size) {
        failed.push(`${bucket}/${name}`);
        continue;
      }
      mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
      writeFileSync(`${to}.part`, Buffer.from(await data.arrayBuffer()), { mode: 0o600 });
      renameSync(`${to}.part`, to);
      utimesSync(to, at, at);
      saved += 1;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`Files: ${saved} new, ${files.length - saved - failed.length} already here.`);
  if (failed.length > 0) throw new Error(`${failed.length} files could not be saved:\n${failed.join("\n")}`);
}

async function setUp(addressFile) {
  console.log("One-time set-up. In Supabase, press Connect and copy the Session pooler address.");
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const address = withoutPassword(await ask.question("Paste the address, leaving [YOUR-PASSWORD] as it is: "));
  ask.close();
  console.log("Now type the database password, twice. It is kept in this Mac's Keychain.");
  execFileSync("security", ["add-generic-password", "-U", ...KEYCHAIN, "-w"], { stdio: "inherit" });
  writeFileSync(addressFile, address, { mode: 0o600 });
}

async function main() {
  mkdirSync(path.join(FOLDER, "database"), { recursive: true, mode: 0o700 });
  const addressFile = path.join(FOLDER, "address.txt");
  if (process.argv.includes("--setup") || !existsSync(addressFile)) await setUp(addressFile);
  const address = readFileSync(addressFile, "utf8").trim();
  const PGPASSWORD = execFileSync("security", ["find-generic-password", ...KEYCHAIN, "-w"], { encoding: "utf8" }).replace(/\n$/, "");
  const env = { PGPASSWORD, PGSSLMODE: "require" };

  const now = new Date();
  const stamp = `${now.toLocaleDateString("en-CA")} ${now.toTimeString().slice(0, 5).replace(":", "")}`;
  const file = path.join(FOLDER, "database", `${stamp}.sql`);
  const rows = saveDatabase(address, file, env);
  console.log(`Database: ${rows.toLocaleString("en")} rows saved in ${file}`);
  await saveFiles(address, path.join(FOLDER, "files"), env);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\n${error.message}`);
    if (/password authentication failed/.test(error.message)) console.error("Enter it again with: npm run backup -- --setup");
    process.exitCode = 1;
  });
}
