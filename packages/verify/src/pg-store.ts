import { recordHash, takeToken, uuidv7, type Decision, type Rule } from "@countersign/core";
import { q, q1, tx } from "@countersign/db";
import type { CountersignStore, NewDecision, PaymentRow, SiteConfig } from "./store";

interface SiteRow {
  id: string;
  slug: string;
  name: string;
  hostname: string;
  pay_to_account: string | null;
  default_asset: string;
  unsigned_default: "browse_only" | "block";
  max_validity_s: number;
  skew_s: number;
  cache_ttl_s: number;
  registry_failure_mode: "fail_closed" | "allow_cached";
  facilitator_url: string | null;
  ip_salt: Buffer;
  is_demo: boolean;
}

export function siteFromRow(r: SiteRow): SiteConfig {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    hostname: r.hostname,
    payTo: r.pay_to_account,
    defaultAsset: r.default_asset,
    unsignedDefault: r.unsigned_default,
    maxValidityS: r.max_validity_s,
    skewS: r.skew_s,
    cacheTtlS: r.cache_ttl_s,
    failureMode: r.registry_failure_mode,
    facilitatorUrl: r.facilitator_url,
    ipSalt: Buffer.from(r.ip_salt).toString("hex"),
    isDemo: r.is_demo,
  };
}

/** Postgres-backed store (local mode). Every write that needs atomicity uses a single statement or a transaction. */
export const pgStore: CountersignStore = {
  async loadSite(slug) {
    const r = await q1<SiteRow>("select * from sites where slug = $1", [slug]);
    return r ? siteFromRow(r) : undefined;
  },

  async rules(siteId) {
    const rows = await q<{ id: string; name: string; enabled: boolean; match: Rule["match"]; action: Rule["action"] }>(
      "select id, name, enabled, match, action from rules where site_id = $1 order by position",
      [siteId],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, enabled: r.enabled, match: r.match, action: r.action }));
  },

  async bans(siteId) {
    const rows = await q<{ owner_account: string; reason: string }>("select owner_account, reason from bans where site_id = $1 and lifted_at is null", [siteId]);
    return new Map(rows.map((r) => [r.owner_account, r.reason]));
  },

  async consumeNonce(siteId, keyid, nonce, expiresAtS) {
    // Atomic: the primary key makes a second insert of the same (site, keyid, nonce) a no-op.
    const r = await q("insert into nonces (site_id, keyid, nonce, expires_at) values ($1, $2, $3, to_timestamp($4)) on conflict do nothing returning 1", [siteId, keyid, nonce, expiresAtS]);
    if (Math.random() < 0.02) q("delete from nonces where expires_at < now()").catch(() => {});
    return r.length === 1;
  },

  async takeRateToken(siteId, owner, ruleId, perMinute) {
    return tx(async (c) => {
      // Materialize the row first. ON CONFLICT waits for a concurrent creator;
      // SELECT FOR UPDATE then serializes every consumer, including the first.
      await c.query("insert into rate_buckets (site_id, owner_account, rule_id, tokens, updated_at) values ($1, $2, $3, $4, now()) on conflict do nothing", [siteId, owner, ruleId, perMinute]);
      const cur = await c.query("select tokens, extract(epoch from updated_at) * 1000 as at from rate_buckets where site_id = $1 and owner_account = $2 and rule_id = $3 for update", [siteId, owner, ruleId]);
      const now = Date.now();
      const b = cur.rows[0] ? { tokens: Number(cur.rows[0].tokens), updatedAt: Number(cur.rows[0].at) } : undefined;
      const r = takeToken(b, perMinute, now);
      await c.query(
        `insert into rate_buckets (site_id, owner_account, rule_id, tokens, updated_at) values ($1, $2, $3, $4, to_timestamp($5 / 1000.0))
         on conflict (site_id, owner_account, rule_id) do update set tokens = excluded.tokens, updated_at = excluded.updated_at`,
        [siteId, owner, ruleId, r.bucket.tokens, now],
      );
      return { allowed: r.allowed, retryAfterS: r.retryAfterS };
    });
  },

  async attestation(siteId, owner, attribute) {
    const r = await q1<{ expires_at: Date }>(
      "select expires_at from owner_attestations where site_id = $1 and owner_account = $2 and attribute = $3 and value = true and expires_at > now()",
      [siteId, owner, attribute],
    );
    return r ? { expiresAt: new Date(r.expires_at).toISOString() } : undefined;
  },

  async appendDecision(d: NewDecision): Promise<Decision> {
    return tx(async (c) => {
      const head = await c.query("select chain_seq, chain_head from sites where id = $1 for update", [d.siteId]);
      const seq = Number(head.rows[0].chain_seq) + 1;
      const prevHash: string = head.rows[0].chain_head;
      const entry = JSON.parse(JSON.stringify({ ...d, seq, prevHash })) as Record<string, unknown>;
      const hash = await recordHash(entry, prevHash);
      const full = { ...entry, recordHash: hash } as unknown as Decision;
      await c.query(
        `insert into decisions (id, site_id, seq, received_at, method, host, path, outcome, reason, action, http_status, rule_name, keyid,
           owner_account, agent_token, agent_name, payment_id, total_ms, tags, entry, prev_hash, record_hash)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [
          d.id, d.siteId, seq, d.receivedAt, d.request.method, d.request.host, d.request.path, d.outcome, d.reason, d.action, d.httpStatus,
          d.ruleName ?? null, d.signature?.keyid ?? null, d.owner?.account ?? null, d.agent?.tokenAddress ?? null, d.agent?.name ?? null,
          d.payment?.id || null, d.totalMs, d.tags ?? [], JSON.stringify(entry), prevHash, hash,
        ],
      );
      await c.query("update sites set chain_seq = $2, chain_head = $3 where id = $1", [d.siteId, seq, hash]);
      return full;
    });
  },

  async beginPayment(p) {
    const id = uuidv7();
    const ins = await q<PaymentRowDb>(
      `insert into payments (id, site_id, payload_sha256, scheme, network, asset, amount_atomic, pay_to, payer, agent_token, owner_account, wallet_match, status)
       values ($1,$2,$3,'exact',$4,$5,$6,$7,$8,$9,$10,$11,'pending') on conflict (payload_sha256) do nothing returning *`,
      [id, p.siteId, p.payloadSha256, p.network, p.asset, p.amountAtomic, p.payTo, p.payer, p.agentToken ?? null, p.owner ?? null, p.walletMatch],
    );
    if (ins[0]) return { row: toPayment(ins[0]), created: true };
    const ex = await q1<PaymentRowDb>("select * from payments where payload_sha256 = $1", [p.payloadSha256]);
    return { row: toPayment(ex!), created: false };
  },

  async finishPayment(id, upd) {
    await q(
      `update payments set status = $2, tx_hash = coalesce($3, tx_hash), error = $4, decision_id = coalesce($5, decision_id),
         settled_at = case when $2 = 'settled' then now() else settled_at end where id = $1`,
      [id, upd.status, upd.txHash ?? null, upd.error ?? null, upd.decisionId ?? null],
    );
  },

  async claimPendingPayment(id, txHash) {
    const r = await q("update payments set status = 'settled', tx_hash = $2, error = null, settled_at = now() where id = $1 and status = 'pending' returning 1", [id, txHash]);
    return r.length === 1;
  },

  async recordPaymentRequired(p) {
    const id = uuidv7();
    await q(
      "insert into payments (id, site_id, decision_id, scheme, network, asset, amount_atomic, pay_to, agent_token, owner_account, status) values ($1,$2,$3,'exact',$4,$5,$6,$7,$8,$9,'required')",
      [id, p.siteId, p.decisionId, p.network, p.asset, p.amountAtomic, p.payTo, p.agentToken ?? null, p.owner ?? null],
    );
    return id;
  },
};

interface PaymentRowDb {
  id: string;
  status: PaymentRow["status"];
  tx_hash: string | null;
  payer: string | null;
  wallet_match: boolean | null;
  error: string | null;
}
function toPayment(r: PaymentRowDb): PaymentRow {
  return { id: r.id, status: r.status, txHash: r.tx_hash, payer: r.payer, walletMatch: r.wallet_match, error: r.error };
}
