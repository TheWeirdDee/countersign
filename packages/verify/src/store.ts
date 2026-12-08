import type { Decision, Rule } from "@countersign/core";

export interface SiteConfig {
  id: string;
  slug: string;
  name: string;
  hostname: string;
  payTo: string | null;
  defaultAsset: string;
  unsignedDefault: "browse_only" | "block";
  maxValidityS: number;
  skewS: number;
  cacheTtlS: number;
  failureMode: "fail_closed" | "allow_cached";
  facilitatorUrl: string | null;
  ipSalt: string;
  isDemo: boolean;
}

export type NewDecision = Omit<Decision, "seq" | "prevHash" | "recordHash">;

export interface PaymentRow {
  id: string;
  status: "required" | "pending" | "settled" | "failed" | "refunded";
  txHash: string | null;
  payer: string | null;
  walletMatch: boolean | null;
  error: string | null;
}

export interface CountersignStore {
  loadSite(slug: string): Promise<SiteConfig | undefined>;
  rules(siteId: string): Promise<Rule[]>;
  /** Active bans: owner account → reason. Never cached (F9 AC2). */
  bans(siteId: string): Promise<Map<string, string>>;
  consumeNonce(siteId: string, keyid: string, nonce: string, expiresAtS: number): Promise<boolean>;
  takeRateToken(siteId: string, owner: string, ruleId: string, perMinute: number): Promise<{ allowed: boolean; retryAfterS: number }>;
  attestation(siteId: string, owner: string, attribute: string): Promise<{ expiresAt: string } | undefined>;
  appendDecision(d: NewDecision): Promise<Decision>;
  /** Insert a pending payment keyed by the signed-transaction digest; returns the existing row on conflict. */
  beginPayment(p: { siteId: string; payloadSha256: string; network: string; asset: string; amountAtomic: string; payTo: string; payer: string; agentToken?: string; owner?: string; walletMatch: boolean }): Promise<{ row: PaymentRow; created: boolean }>;
  finishPayment(id: string, upd: { status: PaymentRow["status"]; txHash?: string; error?: string; decisionId?: string }): Promise<void>;
  /**
   * Move a pending payment to settled only if it is still pending (atomically). Returns true for exactly one caller,
   * so a payment recovered from the chain buys exactly one execution even when retries race.
   */
  claimPendingPayment(id: string, txHash: string): Promise<boolean>;
  recordPaymentRequired(p: { siteId: string; decisionId: string; network: string; asset: string; amountAtomic: string; payTo: string; agentToken?: string; owner?: string }): Promise<string>;
}
