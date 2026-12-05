import "server-only";
import { createSignedFetch, MemoryLedger, type PaymentRecord, type RefusalEvent } from "@countersign/agent";
import type { Ed25519PrivateJwk } from "@countersign/core";

export type DemoAgent = "ada" | "bram" | "cleo" | "evil";

export const AGENT_HOST = (name: DemoAgent) => `https://${name}-countersign.vercel.app`;
export const SIGNATURE_AGENT = (name: DemoAgent) => `${AGENT_HOST(name)}/.well-known/http-message-signatures-directory`;
export const DISPLAY: Record<DemoAgent, string> = { ada: "Ada", bram: "Bram", cleo: "Cleo", evil: "Impostor" };

export function agentKey(name: DemoAgent): Ed25519PrivateJwk {
  const raw = process.env[`${name.toUpperCase()}_AGENT_JWK`];
  if (!raw) throw new Error(`${DISPLAY[name]}'s signing key isn't configured on this deployment`);
  return JSON.parse(raw) as Ed25519PrivateJwk;
}

/** Ada's public badge token address (CIS-2 token of her CIS-8004 agent). Public data; the impostor copies it. */
export function adaBadgeToken(): string {
  const t = process.env.ADA_TOKEN_ADDRESS;
  if (!t) throw new Error("Ada's badge token address isn't configured on this deployment");
  return t;
}

export interface WalletEnv {
  address: string;
  signKeyHex: string;
}
export function wallet(name: "ada" | "cleo"): WalletEnv {
  const address = process.env[`${name.toUpperCase()}_WALLET_ACCOUNT`];
  const signKeyHex = process.env[`${name.toUpperCase()}_WALLET_KEY`];
  if (!address || !signKeyHex) throw new Error(`${DISPLAY[name]}'s payment wallet isn't configured on this deployment`);
  return { address, signKeyHex };
}

/** Budgets the demo agents run with (display units). Prices above these are refused before anything is signed. */
export const DEMO_BUDGET = { maxPerRequest: { CCD: "0.10", USDR: "0.10", EURR: "0.10" }, maxPerDay: { CCD: "5", USDR: "5", EURR: "5" } };

const ledgers = new Map<string, MemoryLedger>();

export async function agentFetch(name: DemoAgent, opts: { pay?: boolean; onRefusal?: (e: RefusalEvent) => void; onPayment?: (p: PaymentRecord) => void } = {}) {
  const key = agentKey(name);
  let payments: Parameters<typeof createSignedFetch>[0]["payments"];
  if (opts.pay && (name === "ada" || name === "cleo")) {
    const { concordiumPaymentScheme } = await import("@countersign/agent/pay");
    const w = wallet(name);
    if (!ledgers.has(name)) ledgers.set(name, new MemoryLedger());
    payments = { scheme: concordiumPaymentScheme(w), budget: DEMO_BUDGET, ledger: ledgers.get(name) };
  }
  // Demo runs show 429s as they happen instead of waiting them out.
  return createSignedFetch({ key, signatureAgent: SIGNATURE_AGENT(name), validitySeconds: 60, maxRateLimitRetries: 0, payments, onRefusal: opts.onRefusal, onPayment: opts.onPayment });
}
