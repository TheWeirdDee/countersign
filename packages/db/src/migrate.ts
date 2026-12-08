import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { db, explainDbError, q, q1 } from "./index";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
async function main() {
  await q("create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now())");
  const host = (() => {
    try {
      return new URL(process.env.DATABASE_URL ?? "").hostname || "(unknown host)";
    } catch {
      return "(DATABASE_URL is not a URL)";
    }
  })();
  console.log(`Migrating the database at ${host}`);
  // Decision records hold non-Latin text (arrows, names); a WIN1252/LATIN1 database refuses them at the first decision.
  const enc = (await q1<{ server_encoding: string }>("show server_encoding"))?.server_encoding;
  if (enc && enc.toUpperCase() !== "UTF8") {
    console.error(`The database's encoding is ${enc}; Countersign needs UTF8. Create it with: createdb -E UTF8 -T template0 <name>`);
    process.exit(1);
  }
  let applied = 0;
  const done = new Set((await q<{ version: string }>("select version from schema_migrations")).map((r) => r.version));
  for (const f of (await readdir(dir)).filter((x) => x.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    const sql = await readFile(join(dir, f), "utf8");
    const c = await db().connect();
    try {
      await c.query("begin");
      await c.query(sql);
      await c.query("insert into schema_migrations (version) values ($1)", [f]);
      await c.query("commit");
      console.log(`applied ${f}`);
      applied++;
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }
  console.log(applied ? `Done: ${applied} migration(s) applied.` : "Done: the database is up to date.");
  await db().end();
}

main().catch(async (e) => {
  // The errors people meet first (wrong port, another server answering, no such database) in one sentence.
  const plain = explainDbError(e);
  if (!plain) throw e;
  console.error(plain);
  await db().end().catch(() => {});
  process.exit(1);
});
