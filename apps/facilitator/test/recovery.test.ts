import { describe, expect, it } from "vitest";
import { AccountAddress, buildBasicAccountSigner, CcdAmount, SequenceNumber, Transaction, TransactionExpiry } from "@concordium/web-sdk";
import { energyOf, feeBound, preBroadcast, settleDecision } from "../src/app";

// A sponsored CCD transfer built and signed locally with a throwaway key, the way the x402 client builds one.
// Nothing is sent to any network.
async function signedTransfer(expiresAt: number) {
  const addr = () => AccountAddress.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
  const signable = Transaction.transfer({ toAddress: addr(), amount: CcdAmount.fromMicroCcd(10_000n) })
    .addMetadata({ sender: addr(), nonce: SequenceNumber.create(1n), expiry: TransactionExpiry.fromEpochSeconds(expiresAt) })
    .addSponsor(addr())
    .build();
  const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  return Transaction.toJSON(await Transaction.sign(signable, buildBasicAccountSigner(key)));
}

// What travels in the x402 payload: the client's toJsonSafe (bigints as numbers, or strings when too large).
const wire = (v: unknown): any =>
  typeof v === "bigint" ? (v > BigInt(Number.MAX_SAFE_INTEGER) ? v.toString() : Number(v)) : Array.isArray(v) ? v.map(wire) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wire(x)])) : v;

describe("before broadcast", () => {
  it("knows the transaction's hash and expiry before it is sent", async () => {
    const exp = Math.floor(Date.now() / 1000) + 55;
    const json = await signedTransfer(exp);
    const a = preBroadcast(json);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.expiry).toBe(exp);
    // Deterministic: the same signed transaction always has the same hash (what the node will report).
    expect(preBroadcast(json).hash).toBe(a.hash);
    expect(preBroadcast(JSON.parse(JSON.stringify(wire(json)))).hash).toBe(a.hash);
    expect(preBroadcast(await signedTransfer(exp)).hash).not.toBe(a.hash);
  });

  it("reads the energy limit the sponsor would pay for", async () => {
    const json = await signedTransfer(Math.floor(Date.now() / 1000) + 55);
    const e = energyOf(JSON.parse(JSON.stringify(wire(json))));
    expect(energyOf(json)).toBe(e);
    expect(e).toBeGreaterThan(0n);
    expect(e).toBeLessThanOrEqual(1500n); // a plain sponsored transfer fits under the default cap
  });
});

describe("fee reservation", () => {
  it("reserves energy × chain price plus the margin, never below the floor", () => {
    expect(feeBound(635n, 10_453n)).toBe((635n * 10_453n * 125n + 99n) / 100n); // ≈ 8.30 CCD
    expect(feeBound(10n, 10_453n)).toBe(7_500_000n); // floor
    expect(feeBound(635n, undefined)).toBe(7_500_000n); // no price from the chain: the floor
  });
});

describe("reconciliation decisions", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  it("finalized outcomes are final", () => {
    expect(settleDecision({ state: "settled", feeMicroCcd: 1n }, null, now)).toBe("settled");
    expect(settleDecision({ state: "failed", feeMicroCcd: 1n }, null, now)).toBe("failed");
  });
  it("chain finalized after the response was lost: still settled, from the recorded hash", () => {
    // The row is still "submitting" (the caller's response was lost); the chain has it finalized.
    expect(settleDecision({ state: "settled", feeMicroCcd: 7_138_462n }, new Date("2026-12-08T11:59:00Z"), now)).toBe("settled");
  });
  it("absent before expiry (+5 min margin) stays unknown; absent after it is failed", () => {
    expect(settleDecision({ state: "absent" }, new Date("2026-12-08T11:58:00Z"), now)).toBe("pending");
    expect(settleDecision({ state: "absent" }, new Date("2026-12-08T11:50:00Z"), now)).toBe("failed");
    expect(settleDecision({ state: "absent" }, null, now)).toBe("pending");
  });
  it("not finalized yet stays pending", () => {
    expect(settleDecision({ state: "pending" }, new Date("2026-12-08T11:00:00Z"), now)).toBe("pending");
  });
});
