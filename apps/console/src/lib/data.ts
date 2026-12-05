import "server-only";
import { q, q1 } from "@countersign/db";
import type { Decision, Rule } from "@countersign/core";

export interface SiteRow {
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
  registry_failure_mode: string;
  facilitator_url: string | null;
  anchor_account: string | null;
  retention_days: number;
  is_demo: boolean;
  chain_seq: string;
  chain_head: string;
}

export async function getSite(slug: string) {
  return q1<SiteRow>("select * from sites where slug = $1", [slug]);
}

export interface DecisionFilter {
  outcome?: string;
  action?: string;
  owner?: string;
  path?: string;
  sinceMinutes?: number;
  tag?: string;
  afterSeq?: number;
  beforeSeq?: number;
  limit?: number;
}

export type DecisionRow = Decision & { seq: number };

export async function listDecisions(siteId: string, f: DecisionFilter = {}): Promise<DecisionRow[]> {
  const where = ["site_id = $1"];
  const p: unknown[] = [siteId];
  const add = (sql: string, v: unknown) => {
    p.push(v);
    where.push(sql.replace("?", `$${p.length}`));
  };
  if (f.outcome) add("outcome = ?", f.outcome);
  if (f.action) add("action = ?", f.action);
  if (f.owner) add("owner_account = ?", f.owner);
  if (f.path) add("path like ?", `${f.path.replace(/[%_\\]/g, "")}%`);
  if (f.sinceMinutes) add("received_at > now() - make_interval(mins => ?)", f.sinceMinutes);
  if (f.tag) add("? = any(tags)", f.tag);
  if (f.afterSeq !== undefined) add("seq > ?", f.afterSeq);
  if (f.beforeSeq !== undefined) add("seq < ?", f.beforeSeq);
  p.push(Math.min(200, f.limit ?? 50));
  const rows = await q<{ entry: Decision; record_hash: string; seq: string }>(
    `select entry, record_hash, seq from decisions where ${where.join(" and ")} order by seq desc limit $${p.length}`,
    p,
  );
  return rows.map((r) => ({ ...r.entry, recordHash: r.record_hash, seq: Number(r.seq) }));
}

export async function getDecision(siteId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const r = await q1<{ entry: Decision; record_hash: string; prev_hash: string; seq: string }>(
    "select entry, record_hash, prev_hash, seq from decisions where site_id = $1 and id = $2",
    [siteId, id],
  );
  return r ? { ...r.entry, recordHash: r.record_hash, prevHash: r.prev_hash, seq: Number(r.seq) } : undefined;
}

export async function listRules(siteId: string): Promise<Rule[]> {
  return q<Rule>("select id, name, enabled, match, action from rules where site_id = $1 order by position", [siteId]);
}

export interface BanRow {
  id: string;
  owner_account: string;
  reason: string;
  created_by: string | null;
  created_at: Date;
  lifted_at: Date | null;
  refused_since: string;
}
export async function listBans(siteId: string) {
  return q<BanRow>(
    `select b.*, (select count(*) from decisions d where d.site_id = b.site_id and d.owner_account = b.owner_account
        and d.reason = 'owner_banned' and d.received_at >= b.created_at)::text as refused_since
     from bans b where site_id = $1 and lifted_at is null order by created_at desc`,
    [siteId],
  );
}

export interface OwnerRow {
  owner_account: string;
  agents: string;
  requests_24h: string;
  last_seen: Date;
  banned: boolean;
  rate_limited: string;
  agent_names: string | null;
}
export async function listOwners(siteId: string) {
  return q<OwnerRow>(
    `select owner_account,
       count(distinct agent_token)::text as agents,
       string_agg(distinct entry->'agent'->>'name', ', ') as agent_names,
       count(*) filter (where received_at > now() - interval '24 hours')::text as requests_24h,
       max(received_at) as last_seen,
       exists(select 1 from bans b where b.site_id = d.site_id and b.owner_account = d.owner_account and b.lifted_at is null) as banned,
       count(*) filter (where reason = 'rate_limited' and received_at > now() - interval '5 minutes')::text as rate_limited
     from decisions d where site_id = $1 and owner_account is not null
     group by site_id, owner_account order by max(received_at) desc limit 200`,
    [siteId],
  );
}

export async function ownerCharged(siteId: string, owner?: string) {
  return q<{ owner_account: string; asset: string; total_atomic: string }>(
    `select owner_account, asset, sum(amount_atomic)::text as total_atomic from payments
     where site_id = $1 and status = 'settled' ${owner ? "and owner_account = $2" : ""} group by owner_account, asset`,
    owner ? [siteId, owner] : [siteId],
  );
}

export async function ownerAgents(siteId: string, owner: string) {
  return q<{ agent_token: string; agent_name: string | null; requests: string; last_seen: Date }>(
    `select agent_token, max(agent_name) as agent_name, count(*)::text as requests, max(received_at) as last_seen
     from decisions where site_id = $1 and owner_account = $2 and agent_token is not null
     group by agent_token order by max(received_at) desc`,
    [siteId, owner],
  );
}

export interface PaymentRow {
  id: string;
  created_at: Date;
  settled_at: Date | null;
  agent_token: string | null;
  owner_account: string | null;
  amount_atomic: string;
  asset: string;
  payer: string | null;
  wallet_match: boolean | null;
  tx_hash: string | null;
  status: string;
  error: string | null;
  decision_id: string | null;
}
export async function listPayments(siteId: string, limit = 100) {
  return q<PaymentRow>("select * from payments where site_id = $1 and status <> 'required' order by created_at desc limit $2", [siteId, limit]);
}

export async function paymentTotals(siteId: string) {
  return q<{ asset: string; today: string; week: string }>(
    `select asset,
       coalesce(sum(amount_atomic) filter (where settled_at > date_trunc('day', now())), 0)::text as today,
       coalesce(sum(amount_atomic) filter (where settled_at > now() - interval '7 days'), 0)::text as week
     from payments where site_id = $1 and status = 'settled' group by asset`,
    [siteId],
  );
}

export interface AnchorRow {
  id: string;
  from_seq: string;
  to_seq: string;
  chain_head: string;
  payload: string;
  tx_hash: string | null;
  status: string;
  error: string | null;
  created_at: Date;
  anchored_at: Date | null;
}
export async function listAnchors(siteId: string) {
  return q<AnchorRow>("select * from anchors where site_id = $1 order by created_at desc limit 50", [siteId]);
}

export async function overviewStats(siteId: string) {
  const k = await q1<{ requests: string; verified_owners: string; blocked: string }>(
    `select count(*)::text as requests,
       count(distinct owner_account) filter (where outcome = 'verified')::text as verified_owners,
       count(*) filter (where http_status in (402, 403, 429))::text as blocked
     from decisions where site_id = $1 and received_at > now() - interval '24 hours'`,
    [siteId],
  );
  const hourly = await q<{ hour: Date; verified: string; invalid: string; unverified: string }>(
    `select date_trunc('hour', received_at) as hour,
       count(*) filter (where outcome = 'verified')::text as verified,
       count(*) filter (where outcome = 'invalid')::text as invalid,
       count(*) filter (where outcome = 'unverified')::text as unverified
     from decisions where site_id = $1 and received_at > now() - interval '24 hours' group by 1 order by 1`,
    [siteId],
  );
  const top = await q<{ owner_account: string; n: string }>(
    `select owner_account, count(*)::text as n from decisions where site_id = $1 and owner_account is not null
       and received_at > now() - interval '24 hours' group by owner_account order by count(*) desc limit 5`,
    [siteId],
  );
  const total = await q1<{ n: string }>("select count(*)::text as n from decisions where site_id = $1", [siteId]);
  return { requests: Number(k?.requests ?? 0), verifiedOwners: Number(k?.verified_owners ?? 0), blocked: Number(k?.blocked ?? 0), hourly, top, totalEver: Number(total?.n ?? 0) };
}
