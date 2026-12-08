import { signRequest, type Ed25519PrivateJwk } from "@countersign/core";
import type { PaymentPayload, PaymentRequired, PaymentRequirements, SettleResponse } from "@x402/core/types";
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, encodePaymentSignatureHeader } from "@x402/core/http";

export { X402_TESTNET as CONCORDIUM_TESTNET } from "@countersign/core";
import { networkFromEnv } from "@countersign/core";

export type RefusalKind = "owner_banned" | "attribute_required" | "rate_limited" | "payment_invalid" | "payment_failed" | "payer_not_agent_wallet" | "over_budget" | "invalid" | "host_blocked";
export interface RefusalEvent {
  kind: RefusalKind;
  host: string;
  url: string;
  status?: number;
  reason?: string;
  detail?: string;
  proofUrl?: string;
  at: string;
}

/** Display-unit budgets per asset, e.g. { CCD: "1" }. */
export interface Budget {
  maxPerRequest: Record<string, string>;
  maxPerDay: Record<string, string>;
}

export interface PaymentScheme {
  createPaymentPayload(x402Version: number, requirements: PaymentRequirements): Promise<Pick<PaymentPayload, "x402Version" | "payload">>;
}

/** Spend ledger; the default keeps state in memory. Persisting implementations let serverless agents keep daily totals. */
export interface SpendLedger {
  spentToday(asset: string): Promise<bigint>;
  reserve(asset: string, atomic: bigint): Promise<void>;
  release(asset: string, atomic: bigint): Promise<void>;
  /**
   * Check and reserve in one step: reserve only if today's spend plus `atomic` stays within `cap`. Ledgers shared by
   * several processes (a database) should implement it, so parallel payments can't pass the check together.
   */
  tryReserve?(asset: string, atomic: bigint, cap: bigint): Promise<boolean>;
}
export class MemoryLedger implements SpendLedger {
  private day = "";
  private spent = new Map<string, bigint>();
  private roll() {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.spent.clear();
    }
  }
  async spentToday(asset: string) {
    this.roll();
    return this.spent.get(asset) ?? 0n;
  }
  async reserve(asset: string, atomic: bigint) {
    this.roll();
    this.spent.set(asset, (this.spent.get(asset) ?? 0n) + atomic);
  }
  async release(asset: string, atomic: bigint) {
    this.roll();
    this.spent.set(asset, (this.spent.get(asset) ?? 0n) - atomic);
  }
  async tryReserve(asset: string, atomic: bigint, cap: bigint) {
    this.roll();
    const next = (this.spent.get(asset) ?? 0n) + atomic;
    if (next > cap) return false;
    this.spent.set(asset, next);
    return true;
  }
}

export interface PaymentRecord {
  url: string;
  amount: string;
  asset: string;
  payTo: string;
  transaction?: string;
  payer?: string;
  success: boolean;
  error?: string;
}

export interface SignedFetchOptions {
  key: Ed25519PrivateJwk;
  signatureAgent: string;
  validitySeconds?: number;
  payments?: {
    network?: string;
    scheme: PaymentScheme;
    budget: Budget;
    /** Asset decimals for budget conversion; CCD and Concordium PLTs used here use 6. */
    decimals?: Record<string, number>;
    ledger?: SpendLedger;
  };
  onRefusal?: (e: RefusalEvent) => void | Promise<void>;
  onPayment?: (p: PaymentRecord) => void | Promise<void>;
  /** Overall per-call cap from a caller (e.g. MCP max_price), display units in the requirement's asset. */
  fetchImpl?: typeof fetch;
  maxRateLimitRetries?: number;
}

export class OverBudgetError extends Error {}

export function toAtomic(display: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(display)) throw new Error(`bad amount ${display}`);
  const [i, f = ""] = display.split(".");
  if (f.length > decimals) throw new Error(`too many decimals in ${display}`);
  return BigInt(i!) * 10n ** BigInt(decimals) + BigInt(f.padEnd(decimals, "0") || "0");
}
export function fromAtomic(atomic: string | bigint, decimals: number): string {
  const v = BigInt(atomic);
  const base = 10n ** BigInt(decimals);
  const f = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${v / base}${f ? "." + f : ""}`;
}

export interface CountersignResponse extends Response {
  countersign?: { result?: string; payment?: SettleResponse & { paymentRecord?: PaymentRecord } };
}

/**
 * A fetch that signs every request with the agent's Web Bot Auth key and handles Countersign refusals:
 * 402 → budget check → x402 payment → retry; 429 → honour Retry-After (≤ 3 times); 403 owner_banned → stop calling
 * that host for an hour; other 403s are reported, never retried.
 */
export function createSignedFetch(opts: SignedFetchOptions) {
  const doFetch = opts.fetchImpl ?? fetch;
  const blockedHosts = new Map<string, number>();
  const ledger = opts.payments?.ledger ?? new MemoryLedger();
  const decimalsFor = (asset: string) => opts.payments?.decimals?.[asset] ?? 6;
  const refuse = async (e: Omit<RefusalEvent, "at">) => {
    await opts.onRefusal?.({ ...e, at: new Date().toISOString() });
  };

  async function send(url: string, init: RequestInit, extra: Record<string, string>): Promise<Response> {
    const method = (init.method ?? "GET").toUpperCase();
    const body = init.body === undefined || init.body === null ? undefined : typeof init.body === "string" ? new TextEncoder().encode(init.body) : new Uint8Array(init.body as ArrayBuffer);
    const headers = new Headers(init.headers);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    for (const h of ["signature", "signature-input", "signature-agent", "content-digest"]) headers.delete(h);
    const sig = await signRequest({ method, url, body }, { key: opts.key, signatureAgent: opts.signatureAgent, validitySeconds: opts.validitySeconds ?? 60 });
    for (const [k, v] of Object.entries(sig)) headers.set(k, v);
    return doFetch(url, { ...init, method, headers, body: body as BodyInit | undefined });
  }

  async function problemOf(res: Response): Promise<{ reason?: string; detail?: string; proof_url?: string }> {
    try {
      return (await res.clone().json()) as { reason?: string; detail?: string; proof_url?: string };
    } catch {
      return {};
    }
  }

  return async function signedFetch(input: string | URL, init: RequestInit & { maxPrice?: string } = {}): Promise<CountersignResponse> {
    const url = String(input);
    const host = new URL(url).host;
    const until = blockedHosts.get(host);
    if (until && until > Date.now()) {
      await refuse({ kind: "host_blocked", host, url, detail: "owner is blocked on this host; not calling it again for an hour" });
      return new Response(JSON.stringify({ reason: "owner_banned", detail: "Not sent: this agent's owner is blocked on this host." }), { status: 403, headers: { "content-type": "application/problem+json" } });
    }
    let res = await send(url, init, {});
    for (let attempt = 0; res.status === 429 && attempt < (opts.maxRateLimitRetries ?? 3); attempt++) {
      const p = await problemOf(res);
      if (p.reason === "replayed") break;
      const wait = Math.min(60, Number(res.headers.get("retry-after") ?? "1"));
      await refuse({ kind: "rate_limited", host, url, status: 429, reason: p.reason, detail: `waiting ${wait}s` });
      await new Promise((r) => setTimeout(r, wait * 1000));
      res = await send(url, init, {});
    }
    if (res.status === 402 && res.headers.get("payment-required") && opts.payments) return pay(url, init, res);
    return afterResponse(url, res);
  };

  async function afterResponse(url: string, res: Response, payment?: CountersignResponse["countersign"]): Promise<CountersignResponse> {
    const host = new URL(url).host;
    if (res.status === 403) {
      const p = await problemOf(res);
      if (p.reason === "owner_banned") {
        blockedHosts.set(host, Date.now() + 3600_000);
        await refuse({ kind: "owner_banned", host, url, status: 403, reason: p.reason, detail: p.detail });
      } else if (p.reason === "attribute_required") {
        await refuse({ kind: "attribute_required", host, url, status: 403, reason: p.reason, detail: p.detail, proofUrl: p.proof_url });
      } else await refuse({ kind: "invalid", host, url, status: 403, reason: p.reason, detail: p.detail });
    }
    const out = res as CountersignResponse;
    out.countersign = { result: res.headers.get("countersign-result") ?? undefined, ...(payment ?? {}) };
    return out;
  }

  async function pay(url: string, init: RequestInit & { maxPrice?: string }, first: Response): Promise<CountersignResponse> {
    const host = new URL(url).host;
    const network = opts.payments!.network ?? networkFromEnv().x402;
    const required: PaymentRequired = decodePaymentRequiredHeader(first.headers.get("payment-required")!);
    const req = required.accepts.find((a) => a.scheme === "exact" && a.network === network);
    if (!req) {
      await refuse({ kind: "payment_invalid", host, url, status: 402, detail: `no exact/${network} option offered` });
      return afterResponse(url, first);
    }
    const dec = decimalsFor(req.asset);
    const atomic = BigInt(req.amount);
    const budget = opts.payments!.budget;
    const perReq = budget.maxPerRequest[req.asset];
    const perDay = budget.maxPerDay[req.asset];
    const capFromCaller = init.maxPrice ? toAtomic(init.maxPrice, dec) : undefined;
    const why =
      perReq === undefined || perDay === undefined ? `no budget configured for ${req.asset}`
      : atomic > toAtomic(perReq, dec) ? `price ${fromAtomic(atomic, dec)} ${req.asset} exceeds maxPerRequest ${perReq}`
      : capFromCaller !== undefined && atomic > capFromCaller ? `price ${fromAtomic(atomic, dec)} ${req.asset} exceeds max_price ${init.maxPrice}`
      : !ledger.tryReserve && (await ledger.spentToday(req.asset)) + atomic > toAtomic(perDay, dec) ? `today's spend would exceed maxPerDay ${perDay} ${req.asset}`
      : ledger.tryReserve && !(await ledger.tryReserve(req.asset, atomic, toAtomic(perDay, dec))) ? `today's spend would exceed maxPerDay ${perDay} ${req.asset}`
      : undefined;
    if (why) {
      await refuse({ kind: "over_budget", host, url, status: 402, detail: why });
      const out = first as CountersignResponse;
      out.countersign = { result: first.headers.get("countersign-result") ?? undefined };
      return out;
    }
    if (!ledger.tryReserve) await ledger.reserve(req.asset, atomic);
    let header: string;
    try {
      const built = await opts.payments!.scheme.createPaymentPayload(2, req);
      const payload: PaymentPayload = { x402Version: 2, resource: required.resource, accepted: req, payload: built.payload };
      header = encodePaymentSignatureHeader(payload);
    } catch (e) {
      await ledger.release(req.asset, atomic);
      await refuse({ kind: "payment_failed", host, url, detail: `couldn't build payment: ${(e as Error).message}` });
      throw e;
    }
    // Retry transport failures with the SAME signed payment: one transaction nonce means at most one charge.
    let res: Response | undefined;
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3 && !res; attempt++) {
      try {
        res = await send(url, init, { "payment-signature": header });
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    const record: PaymentRecord = { url, amount: fromAtomic(atomic, dec), asset: req.asset, payTo: req.payTo, success: false };
    if (!res) {
      // Unknown outcome: keep the reservation (the transaction may have settled) and report it.
      record.error = `no response after paying: ${(lastErr as Error)?.message}`;
      await opts.onPayment?.(record);
      throw lastErr;
    }
    const pr = res.headers.get("payment-response");
    const settle = pr ? decodePaymentResponseHeader(pr) : undefined;
    if (settle?.success) {
      Object.assign(record, { success: true, transaction: settle.transaction, payer: settle.payer });
    } else {
      const p = await problemOf(res);
      record.error = p.detail ?? settle?.errorReason ?? `HTTP ${res.status}`;
      if (!settle?.transaction) await ledger.release(req.asset, atomic); // nothing settled on-chain
      const kind = (["payer_not_agent_wallet", "payment_invalid", "payment_failed"].includes(p.reason ?? "") ? p.reason : "payment_failed") as RefusalKind;
      await refuse({ kind, host, url, status: res.status, reason: p.reason, detail: record.error });
    }
    await opts.onPayment?.(record);
    return afterResponse(url, res, { payment: settle ? { ...settle, paymentRecord: record } : undefined });
  }
}
