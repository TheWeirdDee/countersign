import { afterAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Opt in with COUNTERSIGN_DB_TEST=1 and a migrated, disposable DATABASE_URL. Uses a unique agent name; cleaned up after.
const enabled = process.env.COUNTERSIGN_DB_TEST === "1";
const agent = `test-agent-${Date.now()}`;

afterAll(async () => {
  if (!enabled) return;
  const db = await import("@countersign/db");
  await db.q("delete from agent_spend where agent = $1", [agent]);
  await db.db().end();
});

it.skipIf(!enabled)("parallel payments can't pass the daily cap together", async () => {
  const { dbLedger } = await import("../src/lib/demo/agents");
  const ledger = dbLedger(agent);
  // 20 parallel payments of 0.01 against a 0.05 cap: exactly 5 fit.
  const ok = await Promise.all(Array.from({ length: 20 }, () => ledger.tryReserve!("CCD", 10_000n, 50_000n)));
  expect(ok.filter(Boolean)).toHaveLength(5);
  expect(await ledger.spentToday("CCD")).toBe(50_000n);
  await ledger.release("CCD", 10_000n);
  expect(await ledger.spentToday("CCD")).toBe(40_000n);
}, 60_000);
