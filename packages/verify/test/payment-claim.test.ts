import { afterAll, beforeAll, expect, it } from "vitest";
import { db, q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";
import { pgStore } from "../src/pg-store";

// Opt in with COUNTERSIGN_DB_TEST=1 and a migrated DATABASE_URL (a disposable database: CI uses postgres:16).
// Uses its own throwaway site, deleted afterwards with its payments.
const enabled = process.env.COUNTERSIGN_DB_TEST === "1";
const slug = `test-claim-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
let siteId = "";

beforeAll(async () => {
  if (!enabled) return;
  siteId = uuidv7();
  await q("insert into sites (id, slug, name, hostname, ip_salt) values ($1, $2, 'Claim test', 'claim.test', $3)", [siteId, slug, Buffer.from(crypto.getRandomValues(new Uint8Array(16)))]);
});
afterAll(async () => {
  if (!enabled) return;
  await q("delete from sites where id = $1", [siteId]);
  await db().end();
});

it.skipIf(!enabled)("a pending payment recovered from the chain is claimed by exactly one of many racing retries", async () => {
  const { row, created } = await pgStore.beginPayment({ siteId, payloadSha256: `${slug}-digest`, network: "ccd:test", asset: "CCD", amountAtomic: "10000", payTo: "merchant", payer: "payer", walletMatch: true });
  expect(created).toBe(true);
  expect(row.status).toBe("pending");
  const claims = await Promise.all(Array.from({ length: 12 }, () => pgStore.claimPendingPayment(row.id, "original-transaction")));
  expect(claims.filter(Boolean)).toHaveLength(1);
  const after = await q1<{ status: string; tx_hash: string }>("select status, tx_hash from payments where id = $1", [row.id]);
  expect(after).toEqual({ status: "settled", tx_hash: "original-transaction" });
  // A settled payment is never claimed again.
  expect(await pgStore.claimPendingPayment(row.id, "original-transaction")).toBe(false);
}, 60_000);
