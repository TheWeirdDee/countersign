import { Hono } from "hono";
import { AccountAddress } from "@concordium/web-sdk";
import { canonicalize, sha256Hex } from "@countersign/core";
import { q, q1 } from "@countersign/db";
import { CONCORDIUM_TESTNET_CAIP2, parseGrpcUrl, getConcordiumGrpcUrl, toConcordiumFacilitatorSigner } from "@x402/concordium";
import { ExactConcordiumScheme } from "@x402/concordium/exact/facilitator";
import type { PaymentPayload, PaymentRequirements, SettleResponse } from "@x402/core/types";

const NETWORK = CONCORDIUM_TESTNET_CAIP2;
const PER_PAYER_PER_HOUR = Number(process.env.FACILITATOR_MAX_PER_PAYER_HOUR ?? 60);
const MAX_SETTLEMENTS_PER_DAY = Number(process.env.FACILITATOR_MAX_PER_DAY ?? 500);
const SPONSOR_FLOOR_MICROCCD = BigInt(process.env.FACILITATOR_SPONSOR_FLOOR_MICROCCD ?? 50_000_000); // 50 CCD

let scheme: ExactConcordiumScheme | undefined;
let signer: ReturnType<typeof toConcordiumFacilitatorSigner> | undefined;
function getScheme() {
  if (scheme) return { scheme, signer: signer! };
  const addr = process.env.FACILITATOR_SPONSOR_ACCOUNT;
  const key = process.env.FACILITATOR_SPONSOR_KEY;
  if (!addr || !key) throw new Error("sponsor account not configured");
  const [host, port] = parseGrpcUrl(getConcordiumGrpcUrl(NETWORK));
  signer = toConcordiumFacilitatorSigner(addr, key, { host, port, useTls: true, network: NETWORK });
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

app.get("/", (c) => c.json({ service: "Countersign x402 facilitator", scheme: "exact", network: NETWORK, note: "Concordium testnet only. Sponsors network fees for verified payments." }));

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

async function caps(payer: string): Promise<string | undefined> {
  const hour = await q1<{ n: string }>("select count(*)::text as n from facilitator_settlements where payer = $1 and created_at > now() - interval '1 hour'", [payer]);
  if (Number(hour?.n ?? 0) >= PER_PAYER_PER_HOUR) return `payer cap reached (${PER_PAYER_PER_HOUR} settlements per hour)`;
  const day = await q1<{ n: string }>("select count(*)::text as n from facilitator_settlements where created_at > now() - interval '1 day' and status <> 'failed'");
  if (Number(day?.n ?? 0) >= MAX_SETTLEMENTS_PER_DAY) return "daily sponsor budget reached";
  const { signer } = getScheme();
  const info = await signer.getAccountInfo(signer.getAddress());
  if (BigInt(info.accountAmount.microCcdAmount) < SPONSOR_FLOOR_MICROCCD) return "sponsor balance below its safety floor";
  return undefined;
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
  const capped = await caps(payer);
  if (capped) return c.json({ isValid: false, invalidReason: capped, payer });
  const r = await getScheme().scheme.verify(paymentPayload, paymentRequirements);
  return c.json(r);
});

app.post("/settle", async (c) => {
  const { paymentPayload, paymentRequirements } = (await c.req.json()) as { paymentPayload: PaymentPayload; paymentRequirements: PaymentRequirements };
  const payer = payerOf(paymentPayload) ?? "";
  const digest = await sha256Hex(canonicalize(paymentPayload.payload));
  // Idempotency: one settlement per signed transaction. A duplicate returns the existing result.
  const ins = await q(
    `insert into facilitator_settlements (payload_sha256, payer, network, asset, amount_atomic, pay_to, status) values ($1,$2,$3,$4,$5,$6,'submitting')
     on conflict (payload_sha256) do nothing returning 1`,
    [digest, payer, paymentRequirements.network, paymentRequirements.asset, paymentRequirements.amount, paymentRequirements.payTo],
  );
  if (ins.length === 0) {
    const ex = await q1<{ status: string; tx_hash: string | null; error: string | null }>("select status, tx_hash, error from facilitator_settlements where payload_sha256 = $1", [digest]);
    if (ex?.status === "settled") return c.json({ success: true, transaction: ex.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
    return c.json({ success: false, errorReason: ex?.status === "submitting" ? "settlement_in_progress" : "already_failed", errorMessage: ex?.error ?? undefined, transaction: ex?.tx_hash ?? "", network: paymentRequirements.network, payer } satisfies SettleResponse);
  }
  let r: SettleResponse;
  try {
    r = await getScheme().scheme.settle(paymentPayload, paymentRequirements);
  } catch (e) {
    await q("update facilitator_settlements set status = 'failed', error = $2 where payload_sha256 = $1", [digest, (e as Error).message]);
    return c.json({ success: false, errorReason: "settle_error", errorMessage: (e as Error).message, transaction: "", network: paymentRequirements.network, payer } satisfies SettleResponse, 502);
  }
  await q("update facilitator_settlements set status = $2, tx_hash = $3, error = $4, settled_at = case when $2 = 'settled' then now() end where payload_sha256 = $1", [
    digest,
    r.success ? "settled" : "failed",
    r.transaction || null,
    r.success ? null : (r.errorMessage ?? r.errorReason ?? "failed"),
  ]);
  return c.json(r);
});

export default app;
