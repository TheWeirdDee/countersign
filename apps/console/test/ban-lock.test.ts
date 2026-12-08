import { afterAll, expect, it } from "vitest";
import { db, q } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

// Opt in with COUNTERSIGN_DB_TEST=1 and a migrated DATABASE_URL (a disposable database: CI uses postgres:16).
const enabled = process.env.COUNTERSIGN_DB_TEST === "1";
const ids: string[] = [];
afterAll(async () => {
  if (!enabled) return;
  if (ids.length) await q("delete from demo_runs where id = any($1::uuid[])", [ids]);
  await db().end();
});

it.skipIf(!enabled)("only one ban demo run can be in progress; others start again once it ends", async () => {
  const start = async () => {
    const id = uuidv7();
    try {
      await q("insert into demo_runs (id, scenario, ip_hash, status) values ($1, 'ban', 'test', 'running')", [id]);
      ids.push(id);
      return id;
    } catch (e) {
      if ((e as { code?: string }).code === "23505") return "busy";
      throw e;
    }
  };
  const results = await Promise.all(Array.from({ length: 6 }, start));
  expect(results.filter((r) => r !== "busy")).toHaveLength(1);
  await q("update demo_runs set status = 'done' where id = $1", [results.find((r) => r !== "busy")]);
  expect(await start()).not.toBe("busy");
  await q("update demo_runs set status = 'done' where id = any($1::uuid[])", [ids]);
  // Other scenarios are never limited this way.
  const [c1, c2] = [uuidv7(), uuidv7()];
  ids.push(c1, c2);
  await q("insert into demo_runs (id, scenario, ip_hash, status) values ($1, 'compare', 'test', 'running'), ($2, 'compare', 'test', 'running')", [c1, c2]);
}, 60_000);
