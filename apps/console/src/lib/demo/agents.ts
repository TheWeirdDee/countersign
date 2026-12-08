import "server-only";
import { createSignedFetch, type PaymentRecord, type RefusalEvent, type SpendLedger } from "@countersign/agent";
import { q, q1 } from "@countersign/db";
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

/**
 * The demo agents' daily spend, in the database so every serverless instance shares it. tryReserve checks the cap
 * and adds the amount in one statement, so parallel runs can't both pass the check (UTC days).
 */
export function dbLedger(agent: string): SpendLedger {
  return {
    async spentToday(asset) {
      const r = await q1<{ atomic: string }>("select atomic::text from agent_spend where agent = $1 and day = (now() at time zone 'utc')::date and asset = $2", [agent, asset]);
      return BigInt(r?.atomic ?? 0);
    },
    async reserve(asset, atomic) {
      await q(
        `insert into agent_spend (agent, day, asset, atomic) values ($1, (now() at time zone 'utc')::date, $2, $3)
         on conflict (agent, day, asset) do update set atomic = agent_spend.atomic + excluded.atomic`,
        [agent, asset, atomic.toString()],
      );
    },
    async release(asset, atomic) {
      await q("update agent_spend set atomic = greatest(atomic - $3, 0) where agent = $1 and day = (now() at time zone 'utc')::date and asset = $2", [agent, asset, atomic.toString()]);
    },
    async tryReserve(asset, atomic, cap) {
      if (atomic > cap) return false;
      const r = await q(
        `insert into agent_spend (agent, day, asset, atomic) values ($1, (now() at time zone 'utc')::date, $2, $3)
         on conflict (agent, day, asset) do update set atomic = agent_spend.atomic + excluded.atomic
         where agent_spend.atomic + excluded.atomic <= $4
         returning 1`,
        [agent, asset, atomic.toString(), cap.toString()],
      );
      return r.length === 1;
    },
  };
}

export async function agentFetch(name: DemoAgent, opts: { pay?: boolean; onRefusal?: (e: RefusalEvent) => void; onPayment?: (p: PaymentRecord) => void } = {}) {
  const key = agentKey(name);
  let payments: Parameters<typeof createSignedFetch>[0]["payments"];
  if (opts.pay && (name === "ada" || name === "cleo")) {
    const { concordiumPaymentScheme } = await import("@countersign/agent/pay");
    const w = wallet(name);
    payments = { scheme: concordiumPaymentScheme(w), budget: DEMO_BUDGET, ledger: dbLedger(name) };
  }
  // Demo runs show 429s as they happen instead of waiting them out.
  return createSignedFetch({ key, signatureAgent: SIGNATURE_AGENT(name), validitySeconds: 60, maxRateLimitRetries: 0, payments, onRefusal: opts.onRefusal, onPayment: opts.onPayment });
}
