import type { Check, Outcome, SignatureInfo } from "./pipeline";
import type { ReasonCode } from "./reasons";
import type { RuleAction } from "./policy";

export type ActionType = RuleAction["type"];

/** The persisted decision object (PRD §13.3). */
export interface Decision {
  id: string;
  siteId: string;
  seq: number;
  receivedAt: string;
  request: { method: string; host: string; path: string; ipHash?: string; userAgent?: string };
  outcome: Outcome;
  reason: ReasonCode;
  action: ActionType;
  httpStatus: number;
  ruleId?: string;
  ruleName?: string;
  signature?: SignatureInfo;
  owner?: { account: string };
  agent?: { tokenAddress: string; tokenId: string; name?: string; agentUri: string; cardSha256: string; agentWallet?: string };
  checks: Check[];
  payment?: { id: string; amount: string; asset: string; payTo: string; payer?: string; walletMatch?: boolean; tx?: string; status: "required" | "pending" | "settled" | "failed" };
  ban?: { reason: string };
  stale?: boolean;
  totalMs: number;
  rawSignatureHeaders?: Record<string, string>;
  /** Free-form context, e.g. the demo scenario or "badge lookup only" comparison it belongs to. */
  tags?: string[];
  prevHash: string;
  recordHash: string;
}

/** UUIDv7 (time-ordered). */
export function uuidv7(now = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const ts = BigInt(now);
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
