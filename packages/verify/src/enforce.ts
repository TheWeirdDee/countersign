import {
  canonicalize,
  DEFAULT_CONFIG,
  evaluatePolicy,
  McpRegistryReader,
  MemoryKV,
  problemFor,
  sha256Hex,
  shortAddr,
  networkFromEnv,
  X402_TESTNET,
  toAtomicUnits,
  uuidv7,
  verifyRequest,
  type CachedResolution,
  type Decision,
  type Directory,
  type KV,
  type NetworkConfig,
  type Problem,
  type ReasonCode,
  type RegistryReader,
  type SafeFetch,
  type VerifyResult,
} from "@countersign/core";
import type { PaymentPayload, PaymentRequirements, SettleResponse } from "@x402/core/types";
import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from "@x402/core/http";
import { FacilitatorClient } from "./facilitator";
import type { CountersignStore, NewDecision, PaymentRow, SiteConfig } from "./store";

export { X402_TESTNET };

export interface CountersignOptions {
  site: string;
  store: CountersignStore;
  fetcher: SafeFetch;
  network?: NetworkConfig;
  readers?: RegistryReader[];
  /** Shared across requests in a process; resolution and directory caches (bans are never cached). */
  caches?: { directories: KV<Directory | { error: string; reason: "directory_unreachable" | "directory_invalid" | "directory_signature_invalid" }>; resolutions: KV<CachedResolution> };
  x402Network?: string;
  /** Asset decimals for display ↔ atomic conversion. CCD and the Concordium PLTs used here have 6. */
  decimals?: Record<string, number>;
  /** Base URL of the owner-proof page; `{owner}` and `{attribute}` are filled in. */
  proofUrl?: (site: SiteConfig, owner: string, attribute: string) => string;
  production?: boolean;
  /** Extra decision tags (e.g. a demo run id). */
  tagsFor?: (req: Request) => string[];
}

export type EnforceResult =
  | { kind: "respond"; response: Response; decision: Decision }
  | { kind: "pass"; decision: Decision; headers: Record<string, string> };

const sharedCaches = { directories: new MemoryKV<never>(), resolutions: new MemoryKV<CachedResolution>() };

function resultHeader(d: Pick<Decision, "outcome" | "action" | "reason" | "id"> & { owner?: { account: string }; agent?: { tokenAddress: string } }): string {
  const parts = [`outcome="${d.outcome}"`, `action="${d.action}"`, `reason="${d.reason}"`, `decision="${d.id}"`];
  if (d.owner) parts.push(`owner="${d.owner.account}"`);
  if (d.agent) parts.push(`agent="${d.agent.tokenAddress}"`);
  return parts.join(", ");
}

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createCountersign(opts: CountersignOptions) {
  // Network: from the options, else CONCORDIUM_NETWORK (testnet by default; other networks need every value set).
  const env = opts.network && opts.x402Network ? undefined : networkFromEnv();
  const network = opts.network ?? env!;
  const readers = opts.readers ?? [new McpRegistryReader(network)];
  const caches = opts.caches ?? (sharedCaches as NonNullable<CountersignOptions["caches"]>);
  const x402Network = opts.x402Network ?? env!.x402;
  const decimals = (asset: string) => opts.decimals?.[asset] ?? 6;
  let siteCache: { site: SiteConfig; at: number } | undefined;
  const facilitators = new Map<string, FacilitatorClient>();

  async function site(): Promise<SiteConfig> {
    if (siteCache && Date.now() - siteCache.at < 5000) return siteCache.site;
    const s = await opts.store.loadSite(opts.site);
    if (!s) throw new Error(`Countersign site "${opts.site}" not found`);
    siteCache = { site: s, at: Date.now() };
    return s;
  }

  /** Evaluate one request. `body` must be the exact request body bytes (they are bound by Content-Digest). */
  async function enforce(request: Request, body?: Uint8Array, clientIp?: string): Promise<EnforceResult> {
    const s = await site();
    const started = performance.now();
    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    for (const k of [...headers.keys()]) if (k.startsWith("countersign-")) headers.delete(k); // never trust inbound Countersign-* (A8)

    let v: VerifyResult;
    try {
      v = await verifyRequest(
        { method: request.method, url: request.url, headers, body },
        { siteId: s.id, maxValiditySeconds: s.maxValidityS, skewSeconds: s.skewS, cacheTtlSeconds: s.cacheTtlS, failureMode: s.failureMode, production: opts.production ?? DEFAULT_CONFIG.production },
        { network, readers, fetcher: opts.fetcher, nonces: { consume: (a, b, c, d) => opts.store.consumeNonce(a, b, c, d) }, directories: caches.directories as never, resolutions: caches.resolutions },
      );
    } catch (e) {
      // An internal failure never allows the request (fail closed).
      v = { outcome: "unverified", reason: "registry_unavailable", checks: [], totalMs: Math.round(performance.now() - started) };
      console.error("countersign verify error", e);
    }

    const owner = v.resolved?.owner;
    const agent = v.resolved?.agent;
    const bans = owner ? await opts.store.bans(s.id) : new Map<string, string>();
    const rules = await opts.store.rules(s.id);
    const policy = evaluatePolicy(
      { method: request.method, path: url.pathname, outcome: v.outcome, reason: v.reason, owner, agentToken: agent?.tokenAddress },
      rules,
      { unsignedDefault: s.unsignedDefault, bannedOwners: bans },
    );

    const ipHash = clientIp ? await hmacHex(s.ipSalt, clientIp) : undefined;
    const base: Omit<NewDecision, "action" | "httpStatus" | "reason" | "totalMs"> = {
      id: uuidv7(),
      siteId: s.id,
      receivedAt: new Date().toISOString(),
      request: { method: request.method, host: url.host, path: url.pathname, ...(ipHash ? { ipHash } : {}), ...(request.headers.get("user-agent") ? { userAgent: request.headers.get("user-agent")!.slice(0, 200) } : {}) },
      outcome: v.outcome,
      ruleId: policy.ruleId,
      ruleName: policy.ruleName,
      signature: v.signature,
      owner: owner ? { account: owner } : undefined,
      agent: agent ? { tokenAddress: agent.tokenAddress, tokenId: agent.tokenId, name: agent.name, agentUri: agent.agentUri ?? "", cardSha256: agent.cardSha256, agentWallet: agent.agentWallet ?? undefined } : undefined,
      checks: v.checks,
      stale: v.stale || undefined,
      rawSignatureHeaders: v.rawSignatureHeaders,
      ban: policy.ban,
      tags: opts.tagsFor?.(request),
    };
    const finish = async (action: Decision["action"], reason: ReasonCode, httpStatus: number, extra: Partial<NewDecision> = {}) =>
      opts.store.appendDecision({ ...base, action, reason, httpStatus, totalMs: Math.round(performance.now() - started), ...extra } as NewDecision);

    const refuse = async (action: Decision["action"], reason: ReasonCode, vars: Record<string, string | number | undefined> = {}, extraHeaders: Record<string, string> = {}, extraProblem: Record<string, unknown> = {}, decisionExtra: Partial<NewDecision> = {}) => {
      const p: Problem = problemFor(reason, vars, extraProblem);
      const d = await finish(action, reason, p.status, decisionExtra);
      p.decision = d.id;
      const h = new Headers({ "content-type": "application/problem+json", "cache-control": "no-store", "countersign-result": resultHeader(d), ...extraHeaders });
      if (reason === "unsigned") h.set("accept-signature", 'sig1=("@authority" "@method" "@path" "signature-agent";key="sig1");tag="web-bot-auth";alg="ed25519"');
      if (reason === "registry_unavailable") h.set("retry-after", "15");
      return { kind: "respond" as const, response: new Response(JSON.stringify(p), { status: p.status, headers: h }), decision: d };
    };
    const pass = async (action: Decision["action"], extra: Partial<NewDecision> = {}, headersOut: Record<string, string> = {}) => {
      const d = await finish(action, v.reason, 200, extra);
      return { kind: "pass" as const, decision: d, headers: { "countersign-result": resultHeader(d), ...headersOut } };
    };

    // Failed or incomplete verification
    if (v.outcome === "invalid") return refuse("block", v.reason, { max: s.maxValidityS, url: v.signature?.signatureAgent });
    if (v.outcome === "unverified" && v.reason !== "unsigned") return refuse("block", v.reason, { url: v.signature?.signatureAgent });

    const a = policy.action;
    if (policy.ban) return refuse("block", "owner_banned", { reason: policy.ban.reason });
    switch (a.type) {
      case "allow":
        return pass("allow");
      case "block":
        return v.reason === "unsigned" ? refuse("block", "unsigned") : refuse("block", "rule_blocked", { rule_name: policy.ruleName });
      case "rate_limit": {
        if (!owner) return refuse("block", v.reason === "unsigned" ? "unsigned" : "rule_blocked", { rule_name: policy.ruleName });
        const t = await opts.store.takeRateToken(s.id, owner, policy.ruleId!, a.perMinute);
        if (!t.allowed) return refuse("rate_limit", "rate_limited", { limit: a.perMinute, retry_after: t.retryAfterS }, { "retry-after": String(t.retryAfterS) });
        return pass("rate_limit");
      }
      case "require_attribute": {
        if (!owner) return refuse("require_attribute", "unsigned");
        const att = await opts.store.attestation(s.id, owner, a.attribute);
        if (!att) {
          const proofUrl = opts.proofUrl?.(s, owner, a.attribute) ?? "";
          return refuse("require_attribute", "attribute_required", { attribute: a.attribute, proof_url: proofUrl }, {}, { proof_url: proofUrl, attribute: a.attribute });
        }
        return pass("require_attribute");
      }
      case "charge":
        return charge(request, s, a, v, finish, refuse, pass, base);
    }
  }

  async function facilitator(s: SiteConfig): Promise<FacilitatorClient> {
    const u = s.facilitatorUrl ?? process.env.FACILITATOR_URL;
    if (!u) throw new Error("no facilitator URL configured");
    let f = facilitators.get(u);
    if (!f) facilitators.set(u, (f = new FacilitatorClient(u)));
    return f;
  }

  async function charge(
    request: Request,
    s: SiteConfig,
    a: { amount: string; asset: string; requireAgentWallet?: boolean },
    v: VerifyResult,
    finish: (action: Decision["action"], reason: ReasonCode, status: number, extra?: Partial<NewDecision>) => Promise<Decision>,
    refuse: (action: Decision["action"], reason: ReasonCode, vars?: Record<string, string | number | undefined>, h?: Record<string, string>, ep?: Record<string, unknown>, de?: Partial<NewDecision>) => Promise<EnforceResult>,
    pass: (action: Decision["action"], extra?: Partial<NewDecision>, h?: Record<string, string>) => Promise<EnforceResult>,
    base: { owner?: { account: string }; agent?: { tokenAddress: string; agentWallet?: string } },
  ): Promise<EnforceResult> {
    if (!s.payTo) return refuse("charge", "payment_failed", { why: "this site has no payTo account configured" });
    const fac = await facilitator(s);
    const feePayer = await fac.feePayer(x402Network);
    const amountAtomic = toAtomicUnits(a.amount, decimals(a.asset)).toString();
    const requirement: PaymentRequirements = { scheme: "exact", network: x402Network as PaymentRequirements["network"], asset: a.asset, amount: amountAtomic, payTo: s.payTo, maxTimeoutSeconds: 60, extra: { feePayer } };
    const url = new URL(request.url);
    const resource = { url: `${url.origin}${url.pathname}`, description: `${s.name}: ${url.pathname}`, mimeType: "application/json" };
    const paymentHeader = request.headers.get("payment-signature");
    const paymentInfo = { amount: a.amount, asset: a.asset, payTo: s.payTo };
    const required = () => encodePaymentRequiredHeader({ x402Version: 2, resource, accepts: [requirement] });

    if (!paymentHeader) {
      const d = await refuse("charge", "payment_required", { amount: a.amount, asset: a.asset }, { "payment-required": required() }, {}, { payment: { id: "", ...paymentInfo, status: "required" } });
      return d;
    }
    let payload: PaymentPayload;
    try {
      payload = decodePaymentSignatureHeader(paymentHeader);
    } catch {
      return refuse("charge", "payment_invalid", { why: "PAYMENT-SIGNATURE is not a valid x402 payload" }, { "payment-required": required() });
    }
    const acc = payload.accepted;
    if (payload.x402Version !== 2 || !acc || acc.scheme !== "exact" || acc.network !== requirement.network || acc.asset !== requirement.asset || acc.amount !== requirement.amount || acc.payTo !== requirement.payTo)
      return refuse("charge", "payment_invalid", { why: "the accepted requirement doesn't match this resource's price" }, { "payment-required": required() });
    // V21: the payer is the sponsored transaction's sender, readable before settlement.
    const payer = (payload.payload as { signedTransaction?: { header?: { sender?: string } } }).signedTransaction?.header?.sender;
    if (!payer) return refuse("charge", "payment_invalid", { why: "no sender in the signed transaction" }, { "payment-required": required() });
    const agentWallet = base.agent?.agentWallet;
    const walletMatch = !!agentWallet && payer === agentWallet;
    if ((a.requireAgentWallet ?? true) && base.agent && !walletMatch)
      return refuse("charge", "payer_not_agent_wallet", { wallet_short: agentWallet ? shortAddr(agentWallet) : "(none registered)" }, { "payment-required": required() }, {}, { payment: { id: "", ...paymentInfo, payer, walletMatch: false, status: "failed" } });

    const payloadSha256 = await sha256Hex(canonicalize(payload.payload));
    const { row, created } = await opts.store.beginPayment({ siteId: s.id, payloadSha256, network: x402Network, asset: a.asset, amountAtomic, payTo: s.payTo, payer, agentToken: base.agent?.tokenAddress, owner: base.owner?.account, walletMatch });
    const settledResponse = (tx: string): SettleResponse => ({ success: true, transaction: tx, network: requirement.network, payer });
    if (!created) {
      if (row.status === "settled" && row.txHash) {
        // A payment buys one execution. Never re-enter the protected handler on a retry,
        // even for the same URL: the handler may have side effects.
        return refuse("charge", "payment_invalid", { why: "this payment has already been consumed; check the original result before paying again" }, { "payment-response": encodePaymentResponseHeader(settledResponse(row.txHash)) }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: row.txHash, status: "settled" }, tags: ["payment-replay"] });
      }
      if (row.status === "pending") return recoverPending(row);
      return refuse("charge", "payment_failed", { why: row.error ?? "this payment already failed; sign a new one" }, { "payment-required": required() });
    }
    // The same signed payment arrives again while its first attempt is unresolved (a lost response, a timeout, a
    // crash). Ask the facilitator, which is idempotent per signed transaction and reads the chain by the hash it
    // recorded before broadcasting: never a second transfer. If it settled, this retry gets the original receipt
    // and the one execution it paid for; claimPendingPayment guarantees only one retry does.
    async function recoverPending(row: PaymentRow): Promise<EnforceResult> {
      const stillSettling = (tx?: string) =>
        refuse("charge", "payment_failed", { why: `this payment is still settling${tx ? ` (transaction ${tx.slice(0, 12)}…)` : ""}; retry the same request in a few seconds` }, { "retry-after": "5" }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx, status: "pending" } });
      let st: SettleResponse;
      try {
        st = await fac.settle(payload, requirement);
      } catch {
        return stillSettling();
      }
      if (st.success && st.transaction) {
        if (!(await opts.store.claimPendingPayment(row.id, st.transaction))) {
          return refuse("charge", "payment_invalid", { why: "this payment has already been consumed; check the original result before paying again" }, { "payment-response": encodePaymentResponseHeader(settledResponse(st.transaction)) }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction, status: "settled" }, tags: ["payment-replay"] });
        }
        const res = await pass("charge", { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction, status: "settled" }, tags: ["payment-recovered"] }, { "payment-response": encodePaymentResponseHeader({ ...st, payer }) });
        await opts.store.finishPayment(row.id, { status: "settled", txHash: st.transaction, decisionId: res.decision.id });
        return res;
      }
      if (st.errorReason === "settlement_in_progress") return stillSettling(st.transaction || undefined);
      // The facilitator says it failed (rejected on chain, never broadcast, or expired off chain): no transfer happened.
      await opts.store.finishPayment(row.id, { status: "failed", error: st.errorMessage ?? st.errorReason ?? "settlement failed", txHash: st.transaction || undefined });
      return refuse("charge", "payment_failed", { why: `${st.errorMessage ?? st.errorReason ?? "settlement failed"}; sign a new payment` }, { "payment-required": required() }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction || undefined, status: "failed" } });
    }

    const vr = await fac.verify(payload, requirement).catch((e: Error) => ({ isValid: false, invalidReason: `facilitator unreachable: ${e.message}`, invalidMessage: undefined as string | undefined }));
    if (!vr.isValid) {
      await opts.store.finishPayment(row.id, { status: "failed", error: vr.invalidReason ?? "invalid" });
      return refuse("charge", "payment_invalid", { why: vr.invalidReason ?? vr.invalidMessage ?? "rejected by the facilitator" }, { "payment-required": required() }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, status: "failed" } });
    }
    let st: SettleResponse;
    try {
      st = await fac.settle(payload, requirement);
    } catch (e) {
      // Unknown outcome: stays pending and is reconciled from the chain; never retried here.
      return refuse("charge", "payment_failed", { why: `settlement outcome unknown (${(e as Error).message}); retry shortly` }, { "retry-after": "10" }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, status: "pending" } });
    }
    // Broadcast but not yet final: the payment stays pending; retrying the same request resolves it (recoverPending).
    if (!st.success && st.errorReason === "settlement_in_progress")
      return refuse("charge", "payment_failed", { why: `settlement in progress${st.transaction ? ` (transaction ${st.transaction.slice(0, 12)}…)` : ""}; retry the same request in a few seconds` }, { "retry-after": "5" }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction || undefined, status: "pending" } });
    if (!st.success) {
      await opts.store.finishPayment(row.id, { status: "failed", error: st.errorReason ?? st.errorMessage ?? "settlement failed", txHash: st.transaction || undefined });
      return refuse("charge", "payment_failed", { why: st.errorMessage ?? st.errorReason ?? "settlement failed" }, { "payment-required": required() }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction || undefined, status: "failed" } });
    }
    // The same atomic claim as recovery: whichever request settles this payment first gets its one execution. A
    // recovery retry that won the race already ran the handler; this request then gets the receipt, not a second run.
    if (!(await opts.store.claimPendingPayment(row.id, st.transaction)))
      return refuse("charge", "payment_invalid", { why: "this payment has already been consumed; check the original result before paying again" }, { "payment-response": encodePaymentResponseHeader(settledResponse(st.transaction)) }, {}, { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction, status: "settled" }, tags: ["payment-replay"] });
    const res = await pass("charge", { payment: { id: row.id, ...paymentInfo, payer, walletMatch, tx: st.transaction, status: "settled" } }, { "payment-response": encodePaymentResponseHeader({ ...st, payer }) });
    await opts.store.finishPayment(row.id, { status: "settled", txHash: st.transaction, decisionId: res.decision.id });
    return res;
  }

  return { enforce, site, readers, caches };
}

export type Countersign = ReturnType<typeof createCountersign>;
