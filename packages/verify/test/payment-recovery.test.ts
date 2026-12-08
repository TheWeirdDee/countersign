import { afterEach, expect, it, vi } from "vitest";
import { createCountersign, X402_TESTNET } from "../src/enforce";
import type { PaymentRow } from "../src/store";
import { generateEd25519Jwk, buildDirectoryResponse, signRequest, MemoryKV, type CachedResolution } from "@countersign/core";

afterEach(() => vi.unstubAllGlobals());

/**
 * The chain finalizes the payment but the caller never hears back (the facilitator's response is lost). The agent
 * retries the same request with the same signed payment: it must get the original receipt and the one execution
 * it paid for, with no second transfer, and only once, even when retries race.
 */
async function setup() {
  const key = await generateEd25519Jwk();
  const signatureAgent = "https://audit.example/.well-known/http-message-signatures-directory";
  const directory = await buildDirectoryResponse([key], "audit.example");
  const now = Math.floor(Date.now() / 1000);
  const resolutions = new MemoryKV<CachedResolution>();
  await resolutions.set(`${signatureAgent} ${key.kid}`, {
    storedAt: now, expiresAt: now + 60,
    value: { ok: true, reason: "ok", checks: [], resolved: { owner: "owner", agent: { tokenId: "1", tokenAddress: "agent", owner: "owner", agentWallet: "owner", status: "Active", agentUri: null, metadataHashHex: null, cardSha256: "a".repeat(64) } } },
  });
  const payload = {
    x402Version: 2,
    accepted: { scheme: "exact", network: X402_TESTNET, asset: "CCD", amount: "10000", payTo: "merchant" },
    payload: { signedTransaction: { header: { sender: "owner" }, signature: "one-signed-payment" } },
  };
  // The facilitator: idempotent per signed transaction. `transfers` counts transfers actually made on chain.
  const chain = { transfers: 0, finalized: false };
  let settleMode: "lose-response" | "in-progress" | "normal" = "lose-response";
  vi.stubGlobal("fetch", async (input: URL | string) => {
    const path = new URL(String(input)).pathname;
    if (path === "/supported") return Response.json({ kinds: [{ scheme: "exact", network: X402_TESTNET, extra: { feePayer: "sponsor" } }] });
    if (path === "/verify") return Response.json({ isValid: true });
    if (path === "/settle") {
      if (chain.transfers === 0) chain.transfers = 1; // first sight of this signed transaction: broadcast once
      if (settleMode === "lose-response") { chain.finalized = true; throw new TypeError("fetch failed: socket hang up"); }
      if (settleMode === "in-progress") return Response.json({ success: false, errorReason: "settlement_in_progress", transaction: "original-transaction", network: X402_TESTNET, payer: "owner" });
      return Response.json({ success: true, transaction: "original-transaction", network: X402_TESTNET, payer: "owner" });
    }
    throw new Error(`Unexpected facilitator request: ${path}`);
  });
  let payment: PaymentRow | undefined;
  const cs = createCountersign({
    site: "audit", production: true,
    caches: { directories: new MemoryKV(), resolutions },
    fetcher: async () => ({ status: 200, headers: new Headers(directory.headers), body: new TextEncoder().encode(directory.body) }),
    store: {
      loadSite: async () => ({ id: "site", slug: "audit", name: "Audit", hostname: "store.example", payTo: "merchant", defaultAsset: "CCD", unsignedDefault: "block", maxValidityS: 300, skewS: 5, cacheTtlS: 60, failureMode: "fail_closed", facilitatorUrl: "https://fixture.example", ipSalt: "x", isDemo: false }),
      rules: async () => [{ id: "r", name: "Pay per request", enabled: true, match: {}, action: { type: "charge", amount: "0.01", asset: "CCD" } }],
      bans: async () => new Map(), consumeNonce: async () => true,
      appendDecision: async (d) => ({ ...d, seq: 1, prevHash: "0".repeat(64), recordHash: "a".repeat(64) }),
      beginPayment: async () => {
        if (payment) return { created: false, row: { ...payment } };
        payment = { id: "payment", status: "pending", txHash: null, payer: "owner", walletMatch: true, error: null };
        return { created: true, row: { ...payment } };
      },
      finishPayment: async (_id, u) => { Object.assign(payment!, { status: u.status, txHash: u.txHash ?? payment!.txHash }); },
      // Atomic in the real store (update ... where status = 'pending'); a yield here lets racing retries interleave.
      claimPendingPayment: async (_id, tx) => { await Promise.resolve(); if (payment?.status !== "pending") return false; Object.assign(payment, { status: "settled", txHash: tx }); return true; },
      recordPaymentRequired: async () => "", takeRateToken: async () => ({ allowed: true, retryAfterS: 0 }), attestation: async () => undefined,
    },
  });
  const send = async () => {
    const url = "https://store.example/api/stock?sku=A";
    const headers = await signRequest({ method: "GET", url }, { key, signatureAgent });
    headers["payment-signature"] = Buffer.from(JSON.stringify(payload)).toString("base64");
    return cs.enforce(new Request(url, { headers }));
  };
  return { send, chain, payment: () => payment, mode: (m: typeof settleMode) => (settleMode = m) };
}

it("chain finalized, response lost: the retry gets the original receipt, one execution, no second transfer", async () => {
  const t = await setup();
  const first = await t.send();
  expect(first.kind).toBe("respond");
  expect(first.decision.reason).toBe("payment_failed");
  expect(t.payment()?.status).toBe("pending"); // unknown, not failed
  expect(t.chain.finalized).toBe(true);

  t.mode("normal"); // the facilitator now reports the settled transaction for this signed payment
  const retry = await t.send();
  expect(retry.kind).toBe("pass");
  expect(retry.decision.payment?.tx).toBe("original-transaction");
  if (retry.kind === "pass") {
    const receipt = JSON.parse(Buffer.from(retry.headers["payment-response"]!, "base64").toString());
    expect(receipt.transaction).toBe("original-transaction");
  }
  expect(t.payment()?.status).toBe("settled");

  const again = await t.send();
  expect(again.kind).toBe("respond");
  expect(again.decision.reason).toBe("payment_invalid"); // consumed: one payment buys one execution
  expect(t.chain.transfers).toBe(1);
});

it("still in progress: stays pending with the transaction named, then resolves on a later retry", async () => {
  const t = await setup();
  await t.send();
  t.mode("in-progress");
  const r = await t.send();
  expect(r.kind).toBe("respond");
  expect(r.decision.reason).toBe("payment_failed");
  expect(r.decision.payment?.status).toBe("pending");
  expect(r.decision.payment?.tx).toBe("original-transaction");
  if (r.kind === "respond") expect(r.response.headers.get("retry-after")).toBe("5");
  t.mode("normal");
  expect((await t.send()).kind).toBe("pass");
  expect(t.chain.transfers).toBe(1);
});

it("racing retries of a recovered payment: exactly one execution", async () => {
  const t = await setup();
  await t.send();
  t.mode("normal");
  const results = await Promise.all([t.send(), t.send(), t.send(), t.send()]);
  expect(results.filter((r) => r.kind === "pass")).toHaveLength(1);
  expect(results.filter((r) => r.kind === "respond" && r.decision.reason === "payment_invalid")).toHaveLength(3);
  expect(t.chain.transfers).toBe(1);
});

it("original settlement finishing concurrently with a recovery retry: one transfer, one execution, both get the receipt", async () => {
  const t = await setup();
  // Re-stub the facilitator: the first /settle (the original request) is held open until released; any later
  // /settle (the recovery retry) sees the payment already final on chain, as the idempotent facilitator would.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let settleCalls = 0;
  vi.stubGlobal("fetch", async (input: URL | string) => {
    const path = new URL(String(input)).pathname;
    if (path === "/supported") return Response.json({ kinds: [{ scheme: "exact", network: X402_TESTNET, extra: { feePayer: "sponsor" } }] });
    if (path === "/verify") return Response.json({ isValid: true });
    if (path === "/settle") {
      settleCalls++;
      t.chain.transfers = 1; // one signed transaction: at most one transfer, however often it is settled
      if (settleCalls === 1) await held;
      return Response.json({ success: true, transaction: "original-transaction", network: X402_TESTNET, payer: "owner" });
    }
    throw new Error(`Unexpected facilitator request: ${path}`);
  });
  const original = t.send();
  await vi.waitFor(() => expect(settleCalls).toBe(1));
  const recovery = await t.send(); // arrives while the original is still waiting for its settlement response
  release();
  const first = await original;
  const results = [first, recovery];
  expect(results.filter((r) => r.kind === "pass")).toHaveLength(1);
  const other = results.find((r) => r.kind === "respond")!;
  expect(other.decision.reason).toBe("payment_invalid");
  if (other.kind === "respond") expect(JSON.parse(Buffer.from(other.response.headers.get("payment-response")!, "base64").toString()).transaction).toBe("original-transaction");
  expect(t.chain.transfers).toBe(1);
});
