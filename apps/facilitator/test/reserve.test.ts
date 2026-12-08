import { afterAll, beforeAll, expect, it, vi } from "vitest";

// Opt in with COUNTERSIGN_DB_TEST=1 and a migrated DATABASE_URL (a disposable database: CI uses postgres:16).
// Rows use a unique merchant and payers and are deleted afterwards.
const enabled = process.env.COUNTERSIGN_DB_TEST === "1";
const tag = `test-${Date.now()}-${Math.random().toString(16).slice(2)}`;
let mod: typeof import("../src/app");
let db: typeof import("@countersign/db");

beforeAll(async () => {
  if (!enabled) return;
  vi.stubEnv("FACILITATOR_MAX_PER_MERCHANT_DAY", "5");
  vi.stubEnv("FACILITATOR_MAX_PER_PAYER_HOUR", "3");
  mod = await import("../src/app");
  db = await import("@countersign/db");
});
afterAll(async () => {
  if (!enabled) return;
  await db.q("delete from facilitator_settlements where pay_to like $1 or payer like $1", [`${tag}%`]);
  await db.db().end();
});

const req = (payTo: string) => ({ network: "ccd:test", asset: "CCD", amount: "10000", payTo });

it.skipIf(!enabled)("parallel settlements can't exceed the merchant cap: exactly the cap is reserved", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => mod.reserve(`${tag}-m-${i}`, `${tag}-payer-${i}`, req(`${tag}-merchant`))));
  expect(results.filter((r) => r === "reserved")).toHaveLength(5);
  expect(results.filter((r) => typeof r === "object" && /merchant cap/.test(r.capped))).toHaveLength(15);
}, 60_000);

it.skipIf(!enabled)("the same signed transaction is reserved once; repeats are duplicates", async () => {
  const results = await Promise.all(Array.from({ length: 8 }, () => mod.reserve(`${tag}-dup`, `${tag}-payer-dup`, req(`${tag}-merchant-2`))));
  expect(results.filter((r) => r === "reserved")).toHaveLength(1);
  expect(results.filter((r) => r === "duplicate")).toHaveLength(7);
}, 60_000);

it.skipIf(!enabled)("a payer's hourly cap holds under parallel settlements", async () => {
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => mod.reserve(`${tag}-p-${i}`, `${tag}-one-payer`, req(`${tag}-merchant-3`))));
  expect(results.filter((r) => r === "reserved")).toHaveLength(3);
}, 60_000);

it.skipIf(!enabled)("reconcile releases a reservation that was never broadcast", async () => {
  await db.q(
    `insert into facilitator_settlements (payload_sha256, payer, network, asset, amount_atomic, pay_to, status, fee_reserved_microccd, created_at)
     values ($1,$2,'ccd:test','CCD',1,$3,'submitting',7500000, now() - interval '11 minutes')`,
    [`${tag}-stale`, `${tag}-payer-stale`, `${tag}-merchant-4`],
  );
  await mod.reconcile(200);
  const r = await db.q1<{ status: string; error: string }>("select status, error from facilitator_settlements where payload_sha256 = $1", [`${tag}-stale`]);
  expect(r?.status).toBe("failed");
  expect(r?.error).toMatch(/never broadcast/);
}, 60_000);
