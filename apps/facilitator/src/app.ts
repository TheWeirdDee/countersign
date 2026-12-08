import { Hono } from "hono";
import { AccountAddress, Transaction, TransactionHash } from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import { canonicalize, networkFromEnv, sha256Hex } from "@countersign/core";
import { q, q1, tx } from "@countersign/db";
import { AsyncLocalStorage } from "node:async_hooks";
import { parseGrpcUrl, getConcordiumGrpcUrl, toConcordiumFacilitatorSigner } from "@x402/concordium";
import { ExactConcordiumScheme } from "@x402/concordium/exact/facilitator";
import type { PaymentPayload, PaymentRequirements, SettleResponse } from "@x402/core/types";

const NETWORK = networkFromEnv().x402 as `${string}:${string}`;
const PER_PAYER_PER_HOUR = Number(process.env.FACILITATOR_MAX_PER_PAYER_HOUR ?? 60);
const MAX_SETTLEMENTS_PER_DAY = Number(process.env.FACILITATOR_MAX_PER_DAY ?? 500);
const SPONSOR_FLOOR_MICROCCD = BigInt(process.env.FACILITATOR_SPONSOR_FLOOR_MICROCCD ?? 50_000_000); // 50 CCD
/** Fee reserved per settlement before it is submitted; the finalized fee replaces it. Testnet sponsored transfers cost ~7.14 CCD. */
const FEE_ESTIMATE_MICROCCD = BigInt(process.env.FACILITATOR_FEE_ESTIMATE_MICROCCD ?? 7_500_000);
/** Most network fees the sponsor pays in 24 hours, counting reservations still in flight. */
const MAX_FEES_PER_DAY_MICROCCD = BigInt(process.env.FACILITATOR_MAX_FEES_PER_DAY_MICROCCD ?? 2_000_000_000); // 2,000 CCD
/** Most settlements per merchant (payTo) in 24 hours, so one merchant can't spend the whole sponsor budget. */
const PER_MERCHANT_PER_DAY = Number(process.env.FACILITATOR_MAX_PER_MERCHANT_DAY ?? 250);
/** Most energy one sponsored transaction may ask for (an x402 CCD transfer used 635 on testnet). Caps the fee. */
const MAX_ENERGY = BigInt(process.env.FACILITATOR_MAX_ENERGY ?? 1500);
/** Margin on the chain's energy price for the fee reservation, in percent, for exchange-rate moves before finalization. */
const PRICE_MARGIN_PCT = BigInt(process.env.FACILITATOR_PRICE_MARGIN_PCT ?? 25);
/** A settlement still "submitting" after this long is reconciled against the chain. */
const STALE_AFTER_S = 120;

/** The settlement in progress, so the submit hook can record its transaction hash before finalization. */
const current = new AsyncLocalStorage<{ digest: string }>();

let scheme: ExactConcordiumScheme | undefined;
let signer: ReturnType<typeof toConcordiumFacilitatorSigner> | undefined;
function getScheme() {
  if (scheme) return { scheme, signer: signer! };
  const addr = process.env.FACILITATOR_SPONSOR_ACCOUNT;
  const key = process.env.FACILITATOR_SPONSOR_KEY;
  if (!addr || !key) throw new Error("sponsor account not configured");
  const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
  const base = toConcordiumFacilitatorSigner(addr, key, { host, port, useTls: true, network: NETWORK });
  // Record the transaction hash and expiry BEFORE broadcasting (the hash is computed from the signed transaction).
  // If that write fails, nothing is broadcast. So a broadcast transaction always has its hash on record, and a
  // lost response, crash or timeout after broadcast can always be resolved from the chain by reconcile().
  signer = {
    ...base,
    getAddress: () => base.getAddress(),
    getNetwork: () => base.getNetwork(),
    getAccountInfo: (a) => base.getAccountInfo(a),
    addSponsorSignature: (t) => base.addSponsorSignature(t),
    waitForFinalization: (h, ms) => base.waitForFinalization(h, ms),
    getTokenBalance: (a, t) => base.getTokenBalance(a, t),
    getTokenDecimals: (t) => base.getTokenDecimals(t),
    submitTransaction: async (json) => {
      const at = current.getStore();
      if (at) {
        const { hash, expiry } = preBroadcast(json);
        // Throws (and so blocks the broadcast) if it can't be recorded.
        await q("update facilitator_settlements set tx_hash = $2, tx_expiry = to_timestamp($3), submitted_at = now() where payload_sha256 = $1", [at.digest, hash, expiry]);
        const sent = await base.submitTransaction(json);
        if (sent !== hash) await q("update facilitator_settlements set tx_hash = $2 where payload_sha256 = $1", [at.digest, sent]);
        return sent;
      }
      return base.submitTransaction(json);
    },
  };
  scheme = new ExactConcordiumScheme({ signer, requireFinalization: true, finalizationTimeoutMs: 60_000 });
  return { scheme, signer };
}

/** The hash a signed transaction will have on chain, and its expiry (epoch seconds), before it is sent. */
export function preBroadcast(json: Parameters<typeof Transaction.signableFromJSON>[0]): { hash: string; expiry: number } {
  const signable = Transaction.signableFromJSON(json);
  const hash = Buffer.from(Transaction.getAccountTransactionHash(Transaction.finalize(signable))).toString("hex");
  const e = (signable.header as { expiry?: { expiryEpochSeconds?: bigint | number } }).expiry?.expiryEpochSeconds;
  // Concordium rejects expiries more than 2 hours ahead, so that is a safe bound when the header has none.
  return { hash, expiry: e != null ? Number(e) : Math.floor(Date.now() / 1000) + 7200 };
}

/** The energy a sponsored transaction may spend: the sponsor's fee is at most this times the energy price. */
export function energyOf(json: Parameters<typeof Transaction.signableFromJSON>[0]): bigint {
  const h = Transaction.finalize(Transaction.signableFromJSON(json)).header as { energyAmount?: { value: bigint } | bigint };
  const e = h.energyAmount;
  return typeof e === "bigint" ? e : BigInt(e?.value ?? 0);
}

/** microCCD per unit of energy, from the chain's current exchange rates (cached 10 minutes). */
let price: { microCcdPerEnergyCeil: bigint; at: number } | undefined;
async function energyPrice(): Promise<bigint | undefined> {
  if (price && Date.now() - price.at < 600_000) return price.microCcdPerEnergyCeil;
  try {
    const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
    const client = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: 10_000 });
    const p = (await client.getBlockChainParameters()) as unknown as { euroPerEnergy: { numerator: bigint; denominator: bigint }; microGTUPerEuro: { numerator: bigint; denominator: bigint } };
    const num = BigInt(p.euroPerEnergy.numerator) * BigInt(p.microGTUPerEuro.numerator);
    const den = BigInt(p.euroPerEnergy.denominator) * BigInt(p.microGTUPerEuro.denominator);
    price = { microCcdPerEnergyCeil: (num + den - 1n) / den, at: Date.now() };
    return price.microCcdPerEnergyCeil;
  } catch {
    return price?.microCcdPerEnergyCeil;
  }
}

/**
 * The most this settlement can cost the sponsor: its energy limit times the chain's energy price, plus a margin.
 * That bound is what gets reserved against the daily fee budget. Without a price from the chain, the configured
 * estimate is used, never less.
 */
export function feeBound(energy: bigint, microCcdPerEnergy: bigint | undefined): bigint {
  if (!microCcdPerEnergy) return FEE_ESTIMATE_MICROCCD;
  const bound = (energy * microCcdPerEnergy * (100n + PRICE_MARGIN_PCT) + 99n) / 100n;
  return bound > FEE_ESTIMATE_MICROCCD ? bound : FEE_ESTIMATE_MICROCCD;
}

export const app = new Hono();

app.use("/verify", auth);
app.use("/settle", auth);
async function auth(c: Parameters<Parameters<typeof app.use>[1]>[0], next: () => Promise<void>) {
  const want = process.env.FACILITATOR_API_KEY;
  if (!want) return c.json({ error: "facilitator API key not configured" }, 503);
  if (c.req.header("authorization") !== `Bearer ${want}`) return c.json({ error: "unauthorized" }, 401);
  await next();
}

app.get("/", (c) => c.json({ service: "Countersign x402 facilitator", scheme: "exact", network: NETWORK, note: "Sponsors network fees for verified payments, within a daily budget (GET /budget)." }));

app.get("/supported", (c) => {
  const { scheme } = getScheme();
  return c.json({ kinds: [{ x402Version: 2, scheme: "exact", network: NETWORK, extra: scheme.getExtra(NETWORK) }], extensions: [], signers: { "ccd:*": scheme.getSigners(NETWORK) } });
});

app.get("/health", async (c) => {
  try {
    const { signer } = getScheme();
    const info = await signer.getAccountInfo(signer.getAddress());
    const bal = BigInt(info.accountAmount.microCcdAmount);
    return c.json({ ok: bal >= SPONSOR_FLOOR_MICROCCD, sponsor: signer.getAddress(), sponsorBalanceCcd: Number(bal) / 1e6 });
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message }, 503);
  }
});

function payerOf(p: PaymentPayload): string | undefined {
  return (p.payload as { signedTransaction?: { header?: { sender?: string } } }).signedTransaction?.header?.sender;
}

/** Read-only cap check for /verify. /settle repeats it atomically while reserving the fee (reserve()). */
async function caps(payer: string, payTo?: string): Promise<string | undefined> {
  const r = await q1<{ payer_hour: string; day: string; merchant_day: string; fees: string }>(usageSql, [payer, payTo ?? ""]);
  const capped = overCap(r);
  if (capped) return capped;
  const { signer } = getScheme();
  const info = await signer.getAccountInfo(signer.getAddress());
  if (BigInt(info.accountAmount.microCcdAmount) < SPONSOR_FLOOR_MICROCCD) return "sponsor balance below its safety floor";
  return undefined;
}

const usageSql = `select
    count(*) filter (where payer = $1 and created_at > now() - interval '1 hour' and status <> 'failed')::text as payer_hour,
    count(*) filter (where status <> 'failed')::text as day,
    count(*) filter (where pay_to = $2 and status <> 'failed')::text as merchant_day,
    coalesce(sum(coalesce(fee_microccd, fee_reserved_microccd)) filter (where status <> 'failed' or fee_microccd is not null), 0)::text as fees
  from facilitator_settlements where created_at > now() - interval '1 day'`;

function overCap(r: { payer_hour: string; day: string; merchant_day: string; fees: string } | undefined, feeReserve = FEE_ESTIMATE_MICROCCD): string | undefined {
  if (Number(r?.payer_hour ?? 0) >= PER_PAYER_PER_HOUR) return `payer cap reached (${PER_PAYER_PER_HOUR} settlements per hour)`;
  if (Number(r?.day ?? 0) >= MAX_SETTLEMENTS_PER_DAY) return "daily sponsor budget reached";
  if (Number(r?.merchant_day ?? 0) >= PER_MERCHANT_PER_DAY) return `merchant cap reached (${PER_MERCHANT_PER_DAY} settlements per day)`;
  if (BigInt(r?.fees ?? 0) + feeReserve > MAX_FEES_PER_DAY_MICROCCD) return "daily sponsor fee budget reached";
  return undefined;
}

/**
 * Atomically check the caps and reserve one settlement's fee. A transaction-scoped advisory lock serialises
 * reservations, so N parallel settlements see each other's reservations and can't overspend the budget together.
 * Returns "duplicate" when this signed transaction was already taken.
 */
export async function reserve(digest: string, payer: string, req: Pick<PaymentRequirements, "network" | "asset" | "amount" | "payTo">, feeReserve = FEE_ESTIMATE_MICROCCD): Promise<"reserved" | "duplicate" | { capped: string }> {
  return tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('countersign-facilitator-budget'))");
    const seen = await c.query("select 1 from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (seen.rows.length) return "duplicate" as const;
    const capped = overCap((await c.query(usageSql, [payer, req.payTo])).rows[0], feeReserve);
    if (capped) return { capped };
    await c.query(
      `insert into facilitator_settlements (payload_sha256, payer, network, asset, amount_atomic, pay_to, status, fee_reserved_microccd) values ($1,$2,$3,$4,$5,$6,'submitting',$7)`,
      [digest, payer, req.network, req.asset, req.amount, req.payTo, feeReserve.toString()],
    );
    return "reserved" as const;
  });
}

/** The finalized outcome and sponsor fee of one transaction, read from a Concordium node. */
export type ChainOutcome = { state: "pending" | "absent" } | { state: "settled" | "failed"; feeMicroCcd: bigint | null; detail?: string };
async function chainOutcome(hash: string): Promise<ChainOutcome> {
  const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
  const client = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: 15_000 });
  let st: any;
  try {
    st = await client.getBlockItemStatus(TransactionHash.fromHexString(hash));
  } catch (e) {
    // The node has no record of it: not (or not yet) received. Anything else is a transport error: unknown.
    if ((e as { code?: string }).code === "NOT_FOUND") return { state: "absent" };
    throw e;
  }
  if (st.status !== "finalized") return { state: "pending" };
  const sum = st.outcome?.summary ?? {};
  const fee = sum.sponsor?.cost?.microCcdAmount ?? (typeof sum.cost === "bigint" ? sum.cost : null);
  if (sum.transactionType === "failed") return { state: "failed", feeMicroCcd: fee, detail: `rejected on chain: ${sum.failedTransactionType ?? ""} ${sum.rejectReason?.tag ?? ""}`.trim() };
  return { state: "settled", feeMicroCcd: fee };
}

/** Where one settlement row stands after asking the chain. Only a finalized result or an expired absence is final. */
export function settleDecision(o: ChainOutcome, expiry: Date | null, now = new Date()): "settled" | "failed" | "pending" {
  if (o.state === "settled" || o.state === "failed") return o.state;
  // Absent after its expiry (plus a margin for clock skew): it can never be included, so the transfer didn't happen.
  if (o.state === "absent" && expiry && now.getTime() > expiry.getTime() + 5 * 60_000) return "failed";
  return "pending";
}

type OpenRow = { payload_sha256: string; tx_hash: string | null; tx_expiry: Date | string | null; status: string };

/** Resolve one row from the chain and record it. Returns where it stands. */
async function reconcileOne(r: OpenRow, read: (hash: string) => Promise<ChainOutcome> = chainOutcome): Promise<"settled" | "failed" | "pending"> {
  if (!r.tx_hash) {
    // The hash is recorded before any broadcast, so a row without one was never sent. Released after 10 minutes.
    const old = await q("update facilitator_settlements set status = 'failed', error = 'never broadcast (reconciled)', reconciled_at = now() where payload_sha256 = $1 and status = 'submitting' and tx_hash is null and created_at < now() - interval '10 minutes' returning 1", [r.payload_sha256]);
    return old.length ? "failed" : "pending";
  }
  const o = await read(r.tx_hash);
  const verdict = settleDecision(o, r.tx_expiry ? new Date(r.tx_expiry) : null);
  if (verdict === "pending") return "pending";
  const fee = "feeMicroCcd" in o ? (o.feeMicroCcd?.toString() ?? null) : null;
  const detail = o.state === "absent" ? "not on chain after its expiry (reconciled)" : "detail" in o ? (o.detail ?? null) : null;
  await q(
    `update facilitator_settlements set status = $2, fee_microccd = coalesce($3, fee_microccd), reconciled_at = now(),
       settled_at = case when $2 = 'settled' then coalesce(settled_at, now()) end,
       error = case when $2 = 'failed' then coalesce($4, error) else null end
     where payload_sha256 = $1`,
    [r.payload_sha256, verdict, fee, verdict === "failed" ? detail : null],
  );
  return verdict;
}

/**
 * Settle the books for settlements left "submitting" (a crash, a timeout, a lost response): read each outcome from
 * the chain by its pre-recorded hash. Final only when the chain says so, or when the transaction is absent after
 * its expiry. Settled rows missing their real fee get it filled in.
 */
export async function reconcile(limit = 20): Promise<{ checked: number; settled: number; failed: number; pending: number }> {
  const rows = await q<OpenRow>(
    `select payload_sha256, tx_hash, tx_expiry, status from facilitator_settlements
      where (status = 'submitting' and created_at < now() - make_interval(secs => $1))
         or (status = 'settled' and fee_microccd is null and tx_hash is not null)
      order by created_at limit $2`,
    [STALE_AFTER_S, limit],
  );
  const out = { checked: rows.length, settled: 0, failed: 0, pending: 0 };
  for (const r of rows) {
    try {
      out[await reconcileOne(r)]++;
    } catch {
      out.pending++;
    }
  }
  return out;
}

app.post("/verify", async (c) => {
  const { paymentPayload, paymentRequirements } = (await c.req.json()) as { paymentPayload: PaymentPayload; paymentRequirements: PaymentRequirements };
  const payer = payerOf(paymentPayload);
  if (!payer) return c.json({ isValid: false, invalidReason: "missing sender" });
  try {
    AccountAddress.fromBase58(payer);
  } catch {
    return c.json({ isValid: false, invalidReason: "invalid sender address" });
  }
  const capped = await caps(payer, paymentRequirements.payTo);
  if (capped) return c.json({ isValid: false, invalidReason: capped, payer });
  const r = await getScheme().scheme.verify(paymentPayload, paymentRequirements);
  return c.json(r);
});

app.post("/settle", async (c) => {
  const { paymentPayload, paymentRequirements } = (await c.req.json()) as { paymentPayload: PaymentPayload; paymentRequirements: PaymentRequirements };
  const payer = payerOf(paymentPayload) ?? "";
  const digest = await sha256Hex(canonicalize(paymentPayload.payload));
  // The sponsor's worst case for this transaction: refuse an energy limit above the cap, reserve the bound.
  let energy: bigint;
  try {
    energy = energyOf((paymentPayload.payload as { signedTransaction: Parameters<typeof energyOf>[0] }).signedTransaction);
  } catch (e) {
    return c.json({ success: false, errorReason: "invalid_payload", errorMessage: `unreadable signed transaction: ${(e as Error).message}`, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  }
  if (energy > MAX_ENERGY) return c.json({ success: false, errorReason: "sponsor_cap", errorMessage: `energy limit ${energy} is above the sponsor's cap of ${MAX_ENERGY}`, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  // Idempotency (one settlement per signed transaction) and the sponsor budget, in one database transaction.
  const res = await reserve(digest, payer, paymentRequirements, feeBound(energy, await energyPrice()));
  if (typeof res === "object") return c.json({ success: false, errorReason: "sponsor_cap", errorMessage: res.capped, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  if (res === "duplicate") {
    // A retry of the same signed transaction: never a second transfer. If it is still open, ask the chain now.
    let ex = await q1<OpenRow & { error: string | null }>("select payload_sha256, status, tx_hash, tx_expiry, error from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (ex?.status === "submitting" && ex.tx_hash) {
      await reconcileOne(ex).catch(() => "pending");
      ex = await q1<OpenRow & { error: string | null }>("select payload_sha256, status, tx_hash, tx_expiry, error from facilitator_settlements where payload_sha256 = $1", [digest]);
    }
    if (ex?.status === "settled") return c.json({ success: true, transaction: ex.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
    return c.json({ success: false, errorReason: ex?.status === "submitting" ? "settlement_in_progress" : "already_failed", errorMessage: ex?.error ?? undefined, transaction: ex?.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  }
  let r: SettleResponse;
  try {
    r = await current.run({ digest }, () => getScheme().scheme.settle(paymentPayload, paymentRequirements));
  } catch (e) {
    // Its hash is on record (so it may have been broadcast): the outcome is unknown, not failed. It stays
    // "submitting" for reconcile(), and the caller is told it is in progress. Without a hash it was never sent.
    const row = await q1<{ tx_hash: string | null }>("select tx_hash from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (row?.tx_hash) return c.json({ success: false, errorReason: "settlement_in_progress", errorMessage: (e as Error).message, transaction: row.tx_hash, network: paymentRequirements.network, payer } satisfies SettleResponse);
    await q("update facilitator_settlements set status = 'failed', error = $2 where payload_sha256 = $1", [digest, (e as Error).message]);
    return c.json({ success: false, errorReason: "settle_error", errorMessage: (e as Error).message, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse, 502);
  }
  // A timeout waiting for finalization after broadcast is not a failure yet: reconcile() decides from the chain.
  const submitted = await q1<{ tx_hash: string | null }>("select tx_hash from facilitator_settlements where payload_sha256 = $1", [digest]);
  const unresolved = !r.success && !!submitted?.tx_hash && /finaliz|timeout/i.test(`${r.errorReason} ${r.errorMessage ?? ""}`);
  if (unresolved) return c.json({ success: false, errorReason: "settlement_in_progress", errorMessage: r.errorMessage ?? r.errorReason, transaction: submitted!.tx_hash!, network: paymentRequirements.network, payer } satisfies SettleResponse);
  if (!unresolved)
    await q("update facilitator_settlements set status = $2, tx_hash = coalesce($3, tx_hash), error = $4, settled_at = case when $2 = 'settled' then now() end where payload_sha256 = $1", [
      digest,
      r.success ? "settled" : "failed",
      r.transaction || null,
      r.success ? null : (r.errorMessage ?? r.errorReason ?? "failed"),
    ]);
  // Fill in the real fee for this and any older settlements in the background of this request.
  if (r.success) await reconcile(5).catch(() => {});
  return c.json(r);
});

/** Reconcile interrupted settlements and record real fees. Daily cron (Vercel sends CRON_SECRET) or the API key. */
app.get("/reconcile", async (c) => {
  const auth = c.req.header("authorization");
  const ok = (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`) || (process.env.FACILITATOR_API_KEY && auth === `Bearer ${process.env.FACILITATOR_API_KEY}`);
  if (!ok) return c.json({ error: "unauthorized" }, 401);
  return c.json(await reconcile(50));
});

/** Sponsor spend in the last 24 hours: settlements, fees paid and reserved, against the configured budget. */
app.get("/budget", async (c) => {
  const r = await q1<{ settled: string; open: string; fees_paid: string; fees_reserved: string; amount_settled: string; with_fee: string }>(
    `select count(*) filter (where status = 'settled')::text as settled,
            count(*) filter (where fee_microccd is not null)::text as with_fee,
            count(*) filter (where status = 'submitting')::text as open,
            coalesce(sum(fee_microccd), 0)::text as fees_paid,
            coalesce(sum(fee_reserved_microccd) filter (where status = 'submitting' or (status = 'settled' and fee_microccd is null)), 0)::text as fees_reserved,
            coalesce(sum(amount_atomic) filter (where status = 'settled'), 0)::text as amount_settled
       from facilitator_settlements where created_at > now() - interval '1 day'`,
  );
  const settled = Number(r?.settled ?? 0);
  const feesPaid = Number(r?.fees_paid ?? 0);
  const withFee = Number(r?.with_fee ?? 0);
  return c.json({
    window: "24h",
    network: NETWORK,
    settlements: settled,
    open: Number(r?.open ?? 0),
    feesPaidCcd: feesPaid / 1e6,
    feesReservedCcd: Number(r?.fees_reserved ?? 0) / 1e6,
    // Averaged over settlements whose real fee has been read from the chain; older ones are filled in by /reconcile.
    feePerSettlementCcd: withFee ? Math.round(feesPaid / withFee) / 1e6 : null,
    settlementsWithRecordedFee: withFee,
    amountSettledAtomic: r?.amount_settled ?? "0",
    budget: { maxFeesPerDayCcd: Number(MAX_FEES_PER_DAY_MICROCCD) / 1e6, maxSettlementsPerDay: MAX_SETTLEMENTS_PER_DAY, maxPerMerchantPerDay: PER_MERCHANT_PER_DAY, maxPerPayerPerHour: PER_PAYER_PER_HOUR, maxEnergyPerSettlement: Number(MAX_ENERGY), feeFloorCcd: Number(FEE_ESTIMATE_MICROCCD) / 1e6, reservation: "energy limit × chain energy price × (1 + margin), never below the floor" },
  });
});

export default app;
