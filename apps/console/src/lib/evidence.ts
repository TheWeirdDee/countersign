import "server-only";
import { q1 } from "@countersign/db";
import { ADA_QUOTES_SITE, DEMO_SITE } from "./site-url";

/**
 * Live evidence for /evidence and the landing page: the latest real rows from the demo sites' databases. Nothing
 * here is invented or cached in the repository; when a query fails or finds nothing, the caller shows that instead.
 */

export interface PaymentEvidence {
  site: string;
  decisionId: string | null;
  tx: string;
  amountAtomic: string;
  asset: string;
  payer: string | null;
  payTo: string;
  path: string | null;
  settledAt: string;
}
export interface DecisionEvidence {
  site: string;
  id: string;
  agent: string | null;
  path: string;
  status: number;
  reason: string;
  owner: string | null;
  at: string;
}
export interface AnchorEvidence {
  site: string;
  fromSeq: string;
  toSeq: string;
  tx: string;
  at: string;
}
export interface ProofEvidence {
  site: string;
  owner: string;
  attribute: string;
  verifiedAt: string;
  expiresAt: string;
}

async function safe<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null;
  }
}

/** The latest settled payment on a site, with the decision it paid for. */
export function latestPayment(site: string) {
  return safe(async () => {
    const r = await q1<{ decision_id: string | null; tx_hash: string; amount_atomic: string; asset: string; payer: string | null; pay_to: string; settled_at: Date; path: string | null }>(
      `select p.decision_id, p.tx_hash, p.amount_atomic::text, p.asset, p.payer, p.pay_to, coalesce(p.settled_at, p.created_at) as settled_at, d.path
         from payments p join sites s on s.id = p.site_id left join decisions d on d.id = p.decision_id
        where s.slug = $1 and p.status = 'settled' and p.tx_hash is not null
        order by p.created_at desc limit 1`,
      [site],
    );
    if (!r) return null;
    return { site, decisionId: r.decision_id, tx: r.tx_hash, amountAtomic: r.amount_atomic, asset: r.asset, payer: r.payer, payTo: r.pay_to, path: r.path, settledAt: new Date(r.settled_at).toISOString() } satisfies PaymentEvidence;
  });
}

/** The latest decision on the demo store matching an outcome/reason and, optionally, an agent name. */
export function latestDecision(where: { reason: string; agent?: string; site?: string }) {
  const site = where.site ?? DEMO_SITE;
  return safe(async () => {
    const r = await q1<{ id: string; agent_name: string | null; path: string; http_status: number; reason: string; owner_account: string | null; received_at: Date }>(
      `select d.id, d.agent_name, d.path, d.http_status, d.reason, d.owner_account, d.received_at
         from decisions d join sites s on s.id = d.site_id
        where s.slug = $1 and d.reason = $2 and ($3::text is null or d.agent_name = $3)
        order by d.received_at desc limit 1`,
      [site, where.reason, where.agent ?? null],
    );
    if (!r) return null;
    return { site, id: r.id, agent: r.agent_name, path: r.path, status: r.http_status, reason: r.reason, owner: r.owner_account, at: new Date(r.received_at).toISOString() } satisfies DecisionEvidence;
  });
}

/** The latest anchor of a site's hash chain that is recorded on Concordium. */
export function latestAnchor(site = DEMO_SITE) {
  return safe(async () => {
    const r = await q1<{ from_seq: string; to_seq: string; tx_hash: string; anchored_at: Date | null; created_at: Date }>(
      `select a.from_seq::text, a.to_seq::text, a.tx_hash, a.anchored_at, a.created_at from anchors a join sites s on s.id = a.site_id
        where s.slug = $1 and a.status = 'anchored' and a.tx_hash is not null order by a.to_seq desc limit 1`,
      [site],
    );
    if (!r) return null;
    return { site, fromSeq: r.from_seq, toSeq: r.to_seq, tx: r.tx_hash, at: new Date(r.anchored_at ?? r.created_at).toISOString() } satisfies AnchorEvidence;
  });
}

/** The latest accepted Concordium ID proof recorded for the demo store. */
export function latestProof(site = DEMO_SITE) {
  return safe(async () => {
    const r = await q1<{ owner_account: string; attribute: string; verified_at: Date; expires_at: Date }>(
      `select a.owner_account, a.attribute, a.verified_at, a.expires_at from owner_attestations a join sites s on s.id = a.site_id
        where s.slug = $1 and a.value order by a.verified_at desc limit 1`,
      [site],
    );
    if (!r) return null;
    return { site, owner: r.owner_account, attribute: r.attribute, verifiedAt: new Date(r.verified_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString() } satisfies ProofEvidence;
  });
}

/**
 * The full Concordium ID loop for ONE owner account, if it has happened: an agent refused on /restricted for want
 * of the proof, then that owner account's accepted proof, then the same owner's agent allowed on /restricted.
 */
export function ageLoop(site = DEMO_SITE) {
  return safe(async () => {
    const r = await q1<{ owner: string; refused_id: string; refused_at: Date; refused_agent: string | null; verified_at: Date; expires_at: Date; allowed_id: string; allowed_at: Date; allowed_agent: string | null }>(
      `select r.owner_account as owner, r.id as refused_id, r.received_at as refused_at, r.agent_name as refused_agent,
              a.verified_at, a.expires_at, ok.id as allowed_id, ok.received_at as allowed_at, ok.agent_name as allowed_agent
         from sites s
         join owner_attestations a on a.site_id = s.id and a.value and a.attribute = 'ageOver18'
         join lateral (select d.* from decisions d where d.site_id = s.id and d.owner_account = a.owner_account and d.reason = 'attribute_required'
                         and d.received_at < a.verified_at order by d.received_at desc limit 1) r on true
         join lateral (select d.* from decisions d where d.site_id = s.id and d.owner_account = a.owner_account and d.path = '/restricted'
                         and d.http_status = 200 and d.received_at > a.verified_at order by d.received_at asc limit 1) ok on true
        where s.slug = $1
        order by ok.received_at desc limit 1`,
      [site],
    );
    if (!r) return null;
    const iso = (d: Date) => new Date(d).toISOString();
    return {
      owner: r.owner,
      refused: { site, id: r.refused_id, agent: r.refused_agent, path: "/restricted", status: 403, reason: "attribute_required", owner: r.owner, at: iso(r.refused_at) } satisfies DecisionEvidence,
      proof: { site, owner: r.owner, attribute: "ageOver18", verifiedAt: iso(r.verified_at), expiresAt: iso(r.expires_at) } satisfies ProofEvidence,
      allowed: { site, id: r.allowed_id, agent: r.allowed_agent, path: "/restricted", status: 200, reason: "ok", owner: r.owner, at: iso(r.allowed_at) } satisfies DecisionEvidence,
    };
  });
}

export async function allEvidence() {
  const [adaPays, cleoPays, adaAllowed, copyRefused, anchor, proof] = await Promise.all([
    latestPayment(DEMO_SITE),
    latestPayment(ADA_QUOTES_SITE),
    latestDecision({ reason: "ok", agent: "Ada" }),
    latestDecision({ reason: "bad_signature" }),
    latestAnchor(DEMO_SITE),
    latestProof(DEMO_SITE),
  ]);
  return { adaPays, cleoPays, adaAllowed, copyRefused, anchor, proof };
}
