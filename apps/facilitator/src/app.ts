import { Hono } from "hono";
import { AccountAddress, TransactionHash } from "@concordium/web-sdk";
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
  // Record the transaction hash the moment the transaction is submitted: if finalization or the response is lost,
  // reconcile() can still find the outcome on chain.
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
      const hash = await base.submitTransaction(json);
      const at = current.getStore();
      if (at) await q("update facilitator_settlements set tx_hash = $2, submitted_at = now() where payload_sha256 = $1", [at.digest, hash]).catch(() => {});
      return hash;
    },
  };
  scheme = new ExactConcordiumScheme({ signer, requireFinalization: true, finalizationTimeoutMs: 60_000 });
  return { scheme, signer };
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

function overCap(r: { payer_hour: string; day: string; merchant_day: string; fees: string } | undefined): string | undefined {
  if (Number(r?.payer_hour ?? 0) >= PER_PAYER_PER_HOUR) return `payer cap reached (${PER_PAYER_PER_HOUR} settlements per hour)`;
  if (Number(r?.day ?? 0) >= MAX_SETTLEMENTS_PER_DAY) return "daily sponsor budget reached";
  if (Number(r?.merchant_day ?? 0) >= PER_MERCHANT_PER_DAY) return `merchant cap reached (${PER_MERCHANT_PER_DAY} settlements per day)`;
  if (BigInt(r?.fees ?? 0) + FEE_ESTIMATE_MICROCCD > MAX_FEES_PER_DAY_MICROCCD) return "daily sponsor fee budget reached";
  return undefined;
}

/**
 * Atomically check the caps and reserve one settlement's fee. A transaction-scoped advisory lock serialises
 * reservations, so N parallel settlements see each other's reservations and can't overspend the budget together.
 * Returns "duplicate" when this signed transaction was already taken.
 */
export async function reserve(digest: string, payer: string, req: Pick<PaymentRequirements, "network" | "asset" | "amount" | "payTo">): Promise<"reserved" | "duplicate" | { capped: string }> {
  return tx(async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('countersign-facilitator-budget'))");
    const seen = await c.query("select 1 from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (seen.rows.length) return "duplicate" as const;
    const capped = overCap((await c.query(usageSql, [payer, req.payTo])).rows[0]);
    if (capped) return { capped };
    await c.query(
      `insert into facilitator_settlements (payload_sha256, payer, network, asset, amount_atomic, pay_to, status, fee_reserved_microccd) values ($1,$2,$3,$4,$5,$6,'submitting',$7)`,
      [digest, payer, req.network, req.asset, req.amount, req.payTo, FEE_ESTIMATE_MICROCCD.toString()],
    );
    return "reserved" as const;
  });
}

/** The finalized outcome and sponsor fee of one transaction, read from a Concordium node. */
async function chainOutcome(hash: string): Promise<{ state: "pending" } | { state: "settled" | "failed"; feeMicroCcd: bigint | null; detail?: string }> {
  const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
  const client = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: 15_000 });
  const st = (await client.getBlockItemStatus(TransactionHash.fromHexString(hash))) as any;
  if (st.status !== "finalized") return { state: "pending" };
  const sum = st.outcome?.summary ?? {};
  const fee = sum.sponsor?.cost?.microCcdAmount ?? (typeof sum.cost === "bigint" ? sum.cost : null);
  if (sum.transactionType === "failed") return { state: "failed", feeMicroCcd: fee, detail: `rejected on chain: ${sum.failedTransactionType ?? ""} ${sum.rejectReason?.tag ?? ""}`.trim() };
  return { state: "settled", feeMicroCcd: fee };
}

/**
 * Settle the books for settlements left "submitting" (a crash, a timeout, a lost response). With a transaction
 * hash: read the outcome on chain. Without one after 10 minutes: it was never submitted, so it is marked failed
 * and its reservation released. Settled rows missing their real fee get it filled in.
 */
export async function reconcile(limit = 20): Promise<{ checked: number; settled: number; failed: number; pending: number }> {
  const rows = await q<{ payload_sha256: string; tx_hash: string | null; status: string; created_at: string }>(
    `select payload_sha256, tx_hash, status, created_at::text from facilitator_settlements
      where (status = 'submitting' and created_at < now() - make_interval(secs => $1))
         or (status = 'settled' and fee_microccd is null and tx_hash is not null)
      order by created_at limit $2`,
    [STALE_AFTER_S, limit],
  );
  const out = { checked: rows.length, settled: 0, failed: 0, pending: 0 };
  for (const r of rows) {
    if (!r.tx_hash) {
      const old = await q("update facilitator_settlements set status = 'failed', error = 'never submitted (reconciled)', reconciled_at = now() where payload_sha256 = $1 and status = 'submitting' and tx_hash is null and created_at < now() - interval '10 minutes' returning 1", [r.payload_sha256]);
      if (old.length) out.failed++;
      else out.pending++;
      continue;
    }
    try {
      const o = await chainOutcome(r.tx_hash);
      if (o.state === "pending") {
        out.pending++;
        continue;
      }
      await q(
        `update facilitator_settlements set status = $2, fee_microccd = $3, reconciled_at = now(),
           settled_at = case when $2 = 'settled' then coalesce(settled_at, now()) end,
           error = case when $2 = 'failed' then coalesce($4, error) else error end
         where payload_sha256 = $1`,
        [r.payload_sha256, o.state, o.feeMicroCcd?.toString() ?? null, o.state === "failed" ? (o.detail ?? null) : null],
      );
      out[o.state]++;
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
  // Idempotency (one settlement per signed transaction) and the sponsor budget, in one database transaction.
  const res = await reserve(digest, payer, paymentRequirements);
  if (typeof res === "object") return c.json({ success: false, errorReason: "sponsor_cap", errorMessage: res.capped, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  if (res === "duplicate") {
    const ex = await q1<{ status: string; tx_hash: string | null; error: string | null }>("select status, tx_hash, error from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (ex?.status === "settled") return c.json({ success: true, transaction: ex.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
    return c.json({ success: false, errorReason: ex?.status === "submitting" ? "settlement_in_progress" : "already_failed", errorMessage: ex?.error ?? undefined, transaction: ex?.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  }
  let r: SettleResponse;
  try {
    r = await current.run({ digest }, () => getScheme().scheme.settle(paymentPayload, paymentRequirements));
  } catch (e) {
    // Submitted but not confirmed: leave it "submitting" with its hash for reconcile(); otherwise release the reservation.
    const row = await q1<{ tx_hash: string | null }>("select tx_hash from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (!row?.tx_hash) await q("update facilitator_settlements set status = 'failed', error = $2 where payload_sha256 = $1", [digest, (e as Error).message]);
    return c.json({ success: false, errorReason: "settle_error", errorMessage: (e as Error).message, transaction: row?.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse, 502);
  }
  // A timeout waiting for finalization after submission is not a failure yet: reconcile() decides from the chain.
  const submitted = await q1<{ tx_hash: string | null }>("select tx_hash from facilitator_settlements where payload_sha256 = $1", [digest]);
  const unresolved = !r.success && !!submitted?.tx_hash && /finaliz|timeout/i.test(`${r.errorReason} ${r.errorMessage ?? ""}`);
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
    budget: { maxFeesPerDayCcd: Number(MAX_FEES_PER_DAY_MICROCCD) / 1e6, maxSettlementsPerDay: MAX_SETTLEMENTS_PER_DAY, maxPerMerchantPerDay: PER_MERCHANT_PER_DAY, maxPerPayerPerHour: PER_PAYER_PER_HOUR, feeEstimateCcd: Number(FEE_ESTIMATE_MICROCCD) / 1e6 },
  });
});

export default app;
