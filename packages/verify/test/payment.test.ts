import { afterEach, expect, it, vi } from "vitest";
import { createCountersign, X402_TESTNET } from "../src/enforce";
import type { PaymentRow } from "../src/store";
import { generateEd25519Jwk, buildDirectoryResponse, signRequest, MemoryKV, type CachedResolution } from "@countersign/core";

afterEach(() => vi.unstubAllGlobals());

it("executes a fresh payment once and refuses reuse on the same or another resource", async () => {
  const key = await generateEd25519Jwk();
  const signatureAgent = "https://audit.example/.well-known/http-message-signatures-directory";
  const directory = await buildDirectoryResponse([key], "audit.example");
  const now = Math.floor(Date.now() / 1000);
  const resolutions = new MemoryKV<CachedResolution>();
  await resolutions.set(`${signatureAgent} ${key.kid}`, {
    storedAt: now, expiresAt: now + 60,
    value: { ok: true, reason: "ok", checks: [], resolved: {
      owner: "owner", agent: { tokenId: "1", tokenAddress: "agent", owner: "owner", agentWallet: "owner", status: "Active", agentUri: null, metadataHashHex: null, cardSha256: "a".repeat(64) },
    } },
  });
  const payload = {
    x402Version: 2,
    accepted: { scheme: "exact", network: X402_TESTNET, asset: "CCD", amount: "10000", payTo: "merchant" },
    payload: { signedTransaction: { header: { sender: "owner" }, signature: "one-signed-payment" } },
  };
  let settlements = 0;
  vi.stubGlobal("fetch", async (input: URL | string) => {
    const path = new URL(String(input)).pathname;
    if (path === "/supported") return Response.json({ kinds: [{ scheme: "exact", network: X402_TESTNET, extra: { feePayer: "sponsor" } }] });
    if (path === "/verify") return Response.json({ isValid: true });
    if (path === "/settle") { settlements++; return Response.json({ success: true, transaction: "original-transaction", network: X402_TESTNET, payer: "owner" }); }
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
        if (payment) return { created: false, row: payment };
        payment = { id: "payment", status: "pending", txHash: null, payer: "owner", walletMatch: true, error: null };
        return { created: true, row: payment };
      },
      finishPayment: async (_id, update) => { Object.assign(payment!, { status: update.status, txHash: update.txHash ?? null }); },
      claimPendingPayment: async (_id, tx) => { if (payment?.status !== "pending") return false; Object.assign(payment, { status: "settled", txHash: tx }); return true; },
      recordPaymentRequired: async () => "", takeRateToken: async () => ({ allowed: true, retryAfterS: 0 }), attestation: async () => undefined,
    },
  });
  let executions = 0;
  for (const [index, sku] of ["A", "A", "B"].entries()) {
    const url = `https://store.example/api/stock?sku=${sku}`;
    const headers = await signRequest({ method: "GET", url }, { key, signatureAgent });
    headers["payment-signature"] = Buffer.from(JSON.stringify(payload)).toString("base64");
    const result = await cs.enforce(new Request(url, { headers }));
    if (result.kind === "pass") executions++;
    if (index === 0) expect(result.kind).toBe("pass");
    else {
      expect(result.kind).toBe("respond");
      expect(result.decision.reason).toBe("payment_invalid");
      expect(result.decision.payment?.tx).toBe("original-transaction");
      if (result.kind === "respond") {
        expect(result.response.status).toBe(402);
        expect(result.response.headers.get("payment-response")).toBeTruthy();
      }
    }
  }
  expect(executions).toBe(1);
  expect(settlements).toBe(1);
});
