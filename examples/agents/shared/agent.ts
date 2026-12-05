/**
 * Shared helpers for the example agents. Keys and wallets come from environment variables (see .env.example);
 * nothing secret is stored in this folder.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createSignedFetch, MemoryLedger, type PaymentRecord, type RefusalEvent } from "@countersign/agent";
import type { Ed25519PrivateJwk } from "@countersign/core";

/** Local, gitignored key and wallet files written by `pnpm countersign init` and the setup notes. */
const LOCAL = resolve(import.meta.dirname, "../../../.countersign");
/** Which local wallet file pays for which demo agent (Ada's wallet is owner A's account, Cleo's is owner B's). */
const WALLET_FILE: Record<string, string> = { ada: "wallets/owner-a.json", cleo: "wallets/owner-b.json" };

export const STORE = process.env.STORE_URL ?? "https://northwind-countersign.vercel.app";
export const host = (name: string) => `https://${name}-countersign.vercel.app`;
export const directory = (name: string) => `${host(name)}/.well-known/http-message-signatures-directory`;

export function key(name: string): Ed25519PrivateJwk {
  const raw = process.env[`${name.toUpperCase()}_AGENT_JWK`];
  if (raw) return JSON.parse(raw) as Ed25519PrivateJwk;
  const file = resolve(LOCAL, `agents/${name}.jwk`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Ed25519PrivateJwk;
  throw new Error(`Set ${name.toUpperCase()}_AGENT_JWK, or create .countersign/agents/${name}.jwk with \`pnpm countersign init --name ${name}\`.`);
}

export async function agent(name: string, opts: { pay?: boolean; rateLimitRetries?: number } = {}) {
  let payments: Parameters<typeof createSignedFetch>[0]["payments"];
  if (opts.pay) {
    let address = process.env[`${name.toUpperCase()}_WALLET_ACCOUNT`];
    let signKeyHex = process.env[`${name.toUpperCase()}_WALLET_KEY`];
    const file = WALLET_FILE[name] && resolve(LOCAL, WALLET_FILE[name]);
    if ((!address || !signKeyHex) && file && existsSync(file)) ({ address, signKeyHex } = JSON.parse(readFileSync(file, "utf8")) as { address: string; signKeyHex: string });
    if (!address || !signKeyHex) throw new Error(`Set ${name.toUpperCase()}_WALLET_ACCOUNT and ${name.toUpperCase()}_WALLET_KEY to pay.`);
    const { concordiumPaymentScheme } = await import("@countersign/agent/pay");
    payments = {
      scheme: concordiumPaymentScheme({ address, signKeyHex }),
      budget: { maxPerRequest: { CCD: "0.05" }, maxPerDay: { CCD: "1" } },
      ledger: new MemoryLedger(),
    };
  }
  return createSignedFetch({
    key: key(name),
    signatureAgent: directory(name),
    payments,
    maxRateLimitRetries: opts.rateLimitRetries ?? 0,
    onRefusal: (e: RefusalEvent) => console.log(`  refused: ${e.status ?? ""} ${e.reason ?? e.kind}${e.detail ? ` (${e.detail})` : ""}`),
    onPayment: (p: PaymentRecord) =>
      console.log(`  paid ${p.amount} ${p.asset}${p.transaction ? ` · https://ccdexplorer.io/testnet/transaction/${p.transaction}` : ""}${p.error ? ` · ${p.error}` : ""}`),
  });
}

export async function show(label: string, res: Response) {
  const body = await res.text();
  console.log(`${label} → ${res.status}`);
  console.log(`  countersign-result: ${res.headers.get("countersign-result") ?? "(none)"}`);
  console.log(`  ${body.length > 240 ? `${body.slice(0, 240)}…` : body}`);
}
