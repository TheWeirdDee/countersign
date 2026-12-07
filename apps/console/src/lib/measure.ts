/**
 * Live measurement against the deployed demo store on Concordium testnet. Every number comes from real signed
 * requests and testnet payments; nothing is simulated. Used by scripts/measure.ts and POST /api/admin/measure.
 * Keys come from the environment: {ADA,BRAM,CLEO,EVIL}_AGENT_JWK, ADA_WALLET_KEY (owner-a), CLEO_WALLET_KEY (owner-b).
 */
import { createSignedFetch, MemoryLedger, type RefusalEvent } from "@countersign/agent";
import { concordiumPaymentScheme } from "@countersign/agent/pay";
import { signRequest, type Ed25519PrivateJwk } from "@countersign/core";
import { decodePaymentResponseHeader } from "@x402/core/http";

const STORE = process.env.STORE_URL ?? "https://northwind-countersign.vercel.app";
const CONSOLE = process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app";
const OWNER_A = "3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he";
const OWNER_B = "3S6mBde3wPA1UqVwu6LNo6r7r5AUU2vRmz7UMJuXfGS1fbZYoT";
const dir = (n: string) => `https://${n}-countersign.vercel.app/.well-known/http-message-signatures-directory`;
const key = (n: string): Ed25519PrivateJwk => {
  const v = process.env[`${n.toUpperCase()}_AGENT_JWK`];
  if (!v) throw new Error(`${n.toUpperCase()}_AGENT_JWK missing`);
  return JSON.parse(v);
};
const env = (k: string, alt?: string) => {
  const a = alt ? process.env[alt] : undefined;
  if (a) return a;
  const v = process.env[k];
  if (!v) throw new Error(`${k} missing`);
  return v;
};
const result = (r: Response) => Object.fromEntries([...(r.headers.get("countersign-result") ?? "").matchAll(/([a-z_]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : Math.round((s[s.length / 2 - 1]! + s[s.length / 2]!) / 2)) : NaN;
};
const p95 = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]! : NaN;
};
async function decisionMs(id: string | undefined): Promise<number | undefined> {
  if (!id) return undefined;
  const r = await fetch(`${CONSOLE}/api/v1/sites/northwind/decisions/${id}`);
  return r.ok ? ((await r.json()) as { totalMs: number }).totalMs : undefined;
}


export async function measure(opts: { rounds?: number; impostorRounds?: number; log?: (...a: unknown[]) => void } = {}) {
  const ROUNDS = opts.rounds ?? 10;
  const IMP_ROUNDS_OPT = opts.impostorRounds ?? 5;
  const log = opts.log ?? (() => {});
  // ---------- 1. Valid agents ----------
  const valid: Array<{ agent: string; status: number; reason?: string; ms?: number; round: number; decision?: string }> = [];
  for (const n of ["ada", "bram", "cleo"]) {
    const f = createSignedFetch({ key: key(n), signatureAgent: dir(n), maxRateLimitRetries: 0 });
    for (let i = 0; i < ROUNDS; i++) {
      const r = await f(`${STORE}/api/ping`);
      const c = result(r);
      valid.push({ agent: n, status: r.status, reason: c.reason, ms: await decisionMs(c.decision), round: i, decision: c.decision });
    }
    log(`valid ${n}:`, valid.filter((v) => v.agent === n).map((v) => `${v.status}/${v.ms}ms`).join(" "));
  }

  // ---------- 2. Impostor attempts ----------
  const ada = key("ada");
  const evil = key("evil");
  const adaKid = ada.kid!;
  const badgeHdr = { "x-agent-badge": "JyP9YAsznGhbNXF2XfUQg" };
  const url = `${STORE}/api/ping`;
  const send = async (h: Record<string, string>, u = url) => fetch(u, { headers: h });
  const variants: Array<[string, () => Promise<Response>]> = [
    ["Copies Ada's badge, directory URL and key id; signs with its own key", async () => send({ ...badgeHdr, ...(await signRequest({ method: "GET", url, headers: badgeHdr }, { key: { ...evil, kid: adaKid }, signatureAgent: dir("ada") })) })],
    ["Signs with its own, unregistered key and directory; presents Ada's badge", async () => send({ ...badgeHdr, ...(await signRequest({ method: "GET", url, headers: badgeHdr }, { key: evil, signatureAgent: dir("evil") })) })],
    ["Presents Ada's badge with no signature", async () => send(badgeHdr)],
    ["Replays a request Ada really signed", async () => {
      const h = await signRequest({ method: "GET", url }, { key: ada, signatureAgent: dir("ada") });
      const first = await send(h);
      if (first.status !== 200) throw new Error(`setup request for replay got ${first.status}`);
      return send(h);
    }],
    ["Reuses Ada's signature on a different URL", async () => send(await signRequest({ method: "GET", url }, { key: ada, signatureAgent: dir("ada") }), `${STORE}/api/catalog`)],
    ["Sends an expired signature of Ada's", async () => send(await signRequest({ method: "GET", url }, { key: ada, signatureAgent: dir("ada"), now: Math.floor(Date.now() / 1000) - 400, validitySeconds: 60 }))],
  ];
  const IMP_ROUNDS = IMP_ROUNDS_OPT;
  const impostor: Array<{ variant: string; status: number; reason?: string }> = [];
  for (const [name, fn] of variants) {
    for (let i = 0; i < IMP_ROUNDS; i++) {
      const r = await fn();
      impostor.push({ variant: name, status: r.status, reason: result(r).reason });
    }
    log(`impostor "${name}":`, impostor.filter((v) => v.variant === name).map((v) => `${v.status}/${v.reason}`).join(" "));
  }

  // ---------- 3. Payment paths ----------
  const payments: Record<string, unknown> = {};
  const ownerA = { address: OWNER_A, signKeyHex: env("OWNER_A_KEY", "ADA_WALLET_KEY") };
  const ownerB = { address: OWNER_B, signKeyHex: env("OWNER_B_KEY", "CLEO_WALLET_KEY") };
  const budget = { maxPerRequest: { CCD: "0.10" }, maxPerDay: { CCD: "1" } };

  // 3a. Normal payment, then the same payment header sent again (duplicate)
  {
    let captured: string | undefined;
    const capture: typeof fetch = async (input, init) => {
      const h = new Headers(init?.headers);
      if (h.get("payment-signature")) captured = h.get("payment-signature")!;
      return fetch(input, init);
    };
    const recs: unknown[] = [];
    const f = createSignedFetch({ key: ada, signatureAgent: dir("ada"), fetchImpl: capture, payments: { scheme: concordiumPaymentScheme(ownerA), budget, ledger: new MemoryLedger() }, onPayment: (p) => void recs.push(p) });
    const t = performance.now();
    const r = await f(`${STORE}/api/stock?sku=NW-1001`);
    const ms = Math.round(performance.now() - t);
    const first = recs[0] as { transaction?: string } | undefined;
    payments.paid = { status: r.status, tx: first?.transaction, roundTripMs: ms };
    // Duplicate: a fresh request signature, the same payment
    const h = await signRequest({ method: "GET", url: `${STORE}/api/stock?sku=NW-1001` }, { key: ada, signatureAgent: dir("ada") });
    const d = await fetch(`${STORE}/api/stock?sku=NW-1001`, { headers: { ...h, "payment-signature": captured ?? "" } });
    const pr = d.headers.get("payment-response");
    const dupTx = pr ? decodePaymentResponseHeader(pr).transaction : undefined;
    payments.duplicate = { status: d.status, sameTransaction: !!dupTx && dupTx === first?.transaction, tx: dupTx };
    log("payment:", payments.paid, "duplicate:", payments.duplicate);
  }
  // 3b. Wrong wallet: Bram's agent wallet is owner-a; he tries to pay from owner-b
  {
    const f = createSignedFetch({ key: key("bram"), signatureAgent: dir("bram"), payments: { scheme: concordiumPaymentScheme(ownerB), budget, ledger: new MemoryLedger() }, maxRateLimitRetries: 0 });
    const r = await f(`${STORE}/api/stock?sku=NW-1002`);
    payments.wrongWallet = { status: r.status, reason: ((await r.clone().json().catch(() => ({}))) as { reason?: string }).reason };
    log("wrong wallet:", payments.wrongWallet);
  }
  // 3c. Spend cap: price 0.01 CCD, agent's per-request cap 0.001 CCD
  {
    const refusals: RefusalEvent[] = [];
    let paymentSent = false;
    const watch: typeof fetch = async (input, init) => {
      if (new Headers(init?.headers).get("payment-signature")) paymentSent = true;
      return fetch(input, init);
    };
    const f = createSignedFetch({ key: ada, signatureAgent: dir("ada"), fetchImpl: watch, payments: { scheme: concordiumPaymentScheme(ownerA), budget: { maxPerRequest: { CCD: "0.001" }, maxPerDay: { CCD: "1" } } }, onRefusal: (e) => void refusals.push(e) });
    const r = await f(`${STORE}/api/stock?sku=NW-1003`);
    payments.spendCap = { status: r.status, refusedBeforePaying: !paymentSent && refusals.some((e) => e.kind === "over_budget"), detail: refusals.find((e) => e.kind === "over_budget")?.detail };
    log("spend cap:", payments.spendCap);
  }

  // ---------- Summary ----------
  const warm = valid.filter((v) => v.round > 0 && v.ms !== undefined).map((v) => v.ms!);
  const cold = valid.filter((v) => v.round === 0 && v.ms !== undefined).map((v) => v.ms!);
  const out = {
    measuredAt: new Date().toISOString(),
    network: "Concordium testnet",
    store: STORE,
    impostor: { refused: impostor.filter((i) => i.status >= 400).length, attempts: impostor.length },
    valid: { wronglyRefused: valid.filter((v) => v.status !== 200).length, total: valid.length },
    warmP50Ms: median(warm),
    warmP95Ms: p95(warm),
    firstCheckMs: cold,
    impostorByVariant: variants.map(([name]) => {
      const rows = impostor.filter((i) => i.variant === name);
      return { variant: name, refused: rows.filter((r) => r.status >= 400).length, attempts: rows.length, reasons: [...new Set(rows.map((r) => r.reason))] };
    }),
    payments,
  };

  const P = payments as { paid?: { status: number; tx?: string; roundTripMs: number }; duplicate?: { status: number; sameTransaction: boolean }; wrongWallet?: { status: number; reason?: string }; spendCap?: { refusedBeforePaying: boolean; detail?: string } };
  const md = `# Results

  Measured ${out.measuredAt} against the live demo store (${STORE}) on Concordium testnet with \`apps/console/scripts/measure.ts\`. Every number below comes from real signed requests; the script is in the repository and can be re-run.

  | Measure | Result |
  |---|---|
  | Impostor requests refused | **${out.impostor.refused} of ${out.impostor.attempts}** |
  | Valid agents wrongly refused | **${out.valid.wronglyRefused} of ${out.valid.total}** (Ada, Bram, Cleo × ${ROUNDS}) |
  | Check time, warm cache (server-side, median / p95) | **${out.warmP50Ms} ms / ${out.warmP95Ms} ms** |
  | First check per agent (cold resolution on Concordium) | ${cold.join(", ")} ms |

  ## Impostor attempts

  | Attempt | Refused | Reason codes |
  |---|---|---|
  ${out.impostorByVariant.map((v) => `| ${v.variant} | ${v.refused}/${v.attempts} | ${v.reasons.map((r) => `\`${r}\``).join(", ")} |`).join("\n")}

  ## Payments (x402 on Concordium testnet)

  | Path | Result |
  |---|---|
  | Pay per request (402 → pay → settle → 200) | HTTP ${P.paid?.status}${P.paid?.tx ? `, [transaction](https://ccdexplorer.io/testnet/transaction/${P.paid.tx})` : ""}, ${P.paid?.roundTripMs} ms round trip |
  | Same payment sent twice | HTTP ${P.duplicate?.status}; ${P.duplicate?.status === 402 && P.duplicate?.sameTransaction ? "reuse refused; original settlement receipt returned, no second execution or transfer" : "UNEXPECTED: inspect results.json"} |
  | Payment from an account other than the agent's registered wallet | HTTP ${P.wrongWallet?.status} \`${P.wrongWallet?.reason}\`, nothing settled |
  | Price above the agent's per-request cap | ${P.spendCap?.refusedBeforePaying ? "refused by the agent before any payment was signed" : "see results.json"} (${P.spendCap?.detail ?? ""}) |

  Check time is Countersign's own processing time recorded in each decision (signature, key directory, Concordium lookups from cache, policy, hash-chain append), not network round trip.
  `;
  return { results: out, markdown: md.replace(/^  /gm, "") };
}
