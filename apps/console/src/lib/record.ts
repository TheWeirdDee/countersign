import "server-only";
import { anchorPayload, canonicalize, sha256Hex, uuidv7, verifyChain, verifyCheckpoint, type ChainReport, type ChainRow } from "@countersign/core";
import { q, q1, tx } from "@countersign/db";

/** Verify a consistent database snapshot against the independently finalized anchor. */
export async function verifySiteChain(siteId: string): Promise<ChainReport & { from: number; evidence?: string }> {
  const snapshot = await tx(async (c) => {
    await c.query("set transaction isolation level repeatable read read only");
    const rows = await c.query("select id, seq, prev_hash, record_hash, entry from decisions where site_id = $1 order by seq", [siteId]);
    const site = await c.query("select chain_seq, chain_head from sites where id = $1", [siteId]);
    const anchors = await c.query("select to_seq, chain_head, tx_hash from anchors where site_id = $1 and status = 'anchored' order by to_seq desc limit 1", [siteId]);
    return { rows: rows.rows, site: site.rows[0], anchor: anchors.rows[0] };
  });
  const chain: ChainRow[] = snapshot.rows.map((r) => ({ id: r.id, seq: Number(r.seq), prevHash: r.prev_hash, recordHash: r.record_hash, entry: r.entry }));
  const from = chain[0]?.seq ?? 0;
  const report = await verifyChain(chain, from > 1 ? chain[0]!.prevHash : undefined);
  const fail = (why: string, seq = Number(snapshot.site?.chain_seq ?? 0)) => ({ ...report, ok: false, from, brokenAt: { id: "", seq, why } });
  if (!report.ok) return { ...report, from };
  if (!snapshot.site || Number(snapshot.site.chain_seq) !== (chain.at(-1)?.seq ?? 0) || snapshot.site.chain_head !== report.head)
    return fail("stored chain head or final sequence disagrees with the retained records");
  if (!snapshot.anchor) return { ...report, from, evidence: "Internal consistency only: no finalized anchor is available." };
  const anchor = snapshot.anchor;
  const trustedAccount = process.env.ANCHOR_ACCOUNT;
  if (!trustedAccount) return { ...report, from, evidence: "Internal consistency only: no trusted anchor account is configured." };
  try {
    const { grpcClient } = await import("@countersign/agent/concordium");
    const { TransactionHash, AccountAddress } = await import("@concordium/web-sdk");
    const status = await grpcClient().getBlockItemStatus(TransactionHash.fromHexString(anchor.tx_hash));
    const summary = status?.status === "finalized" ? status.outcome.summary : null;
    if (!summary || summary.type !== "accountTransaction" || summary.transactionType !== "registerData")
      return fail("anchor transaction is not a finalized RegisterData transaction", Number(anchor.to_seq));
    if (AccountAddress.toBase58(summary.sender) !== trustedAccount)
      return fail("anchor was not submitted by the configured trusted account", Number(anchor.to_seq));
    const payload = Buffer.from(summary.dataRegistered.data, "hex").toString("utf8");
    if (payload !== anchorPayload(siteId, Number(anchor.to_seq), anchor.chain_head))
      return fail("database anchor disagrees with finalized Concordium data", Number(anchor.to_seq));
    const checkpoint = verifyCheckpoint(chain, Number(anchor.to_seq), anchor.chain_head);
    if (checkpoint === "mismatch") return fail("records disagree with the finalized Concordium anchor", Number(anchor.to_seq));
    if (checkpoint === "unavailable") return { ...report, from, evidence: "Internal consistency only: the finalized anchor is outside the retained records." };
    return { ...report, from, evidence: `Matched finalized Concordium anchor #${anchor.to_seq}. ${from > 1 ? "Only the retained range was checked; earlier records are unavailable." : "Records start at genesis."}` };
  } catch {
    return { ...report, from, evidence: "Internal consistency only: Concordium anchor verification is unavailable. Retry before relying on this record." };
  }
}

/** Anchor the site's current chain head on Concordium testnet with a RegisterData transaction. */
export async function anchorSite(siteId: string) {
  const account = process.env.ANCHOR_ACCOUNT;
  const key = process.env.ANCHOR_KEY;
  if (!account || !key) throw new Error("Anchoring isn't configured on this deployment (ANCHOR_ACCOUNT, ANCHOR_KEY)");
  const s = await q1<{ chain_seq: string; chain_head: string }>("select chain_seq, chain_head from sites where id = $1", [siteId]);
  if (!s || s.chain_seq === "0") throw new Error("Nothing to anchor yet");
  const last = await q1<{ to_seq: string }>("select to_seq from anchors where site_id = $1 and status = 'anchored' order by to_seq desc limit 1", [siteId]);
  if (last && last.to_seq === s.chain_seq) return { skipped: true as const };
  const payload = anchorPayload(siteId, Number(s.chain_seq), s.chain_head);
  const id = uuidv7();
  await q("insert into anchors (id, site_id, from_seq, to_seq, chain_head, payload, status) values ($1,$2,$3,$4,$5,$6,'pending')", [
    id, siteId, Number(last?.to_seq ?? 0) + 1, s.chain_seq, s.chain_head, payload,
  ]);
  try {
    const { grpcClient, registerData } = await import("@countersign/agent/concordium");
    const { buildBasicAccountSigner } = await import("@concordium/web-sdk");
    const out = await registerData(grpcClient(), { address: account, signer: buildBasicAccountSigner(key), signKeyHex: key }, new TextEncoder().encode(payload));
    await q("update anchors set tx_hash = $2, status = $3, error = $4, anchored_at = case when $3 = 'anchored' then now() end where id = $1", [
      id, out.hash, out.success ? "anchored" : "failed", out.success ? null : out.detail,
    ]);
    return { skipped: false as const, id, tx: out.hash, success: out.success };
  } catch (e) {
    await q("update anchors set status = 'failed', error = $2 where id = $1", [id, (e as Error).message.slice(0, 500)]);
    throw e;
  }
}

/** Incident file for one owner: every decision about them, with chain links and the latest anchor, hashed. */
export async function buildIncident(siteId: string, owner: string, createdBy: string | null, from?: string, to?: string) {
  const rows = await q<{ entry: Record<string, unknown>; record_hash: string }>(
    `select entry, record_hash from decisions where site_id = $1 and owner_account = $2
       and ($3::timestamptz is null or received_at >= $3) and ($4::timestamptz is null or received_at <= $4) order by seq`,
    [siteId, owner, from ?? null, to ?? null],
  );
  const anchor = await q1("select to_seq, chain_head, tx_hash, anchored_at from anchors where site_id = $1 and status = 'anchored' order by to_seq desc limit 1", [siteId]);
  const site = await q1<{ slug: string; name: string; hostname: string }>("select slug, name, hostname from sites where id = $1", [siteId]);
  const file = {
    kind: "countersign.incident.v1",
    generatedAt: new Date().toISOString(),
    network: "concordium-testnet",
    site,
    owner,
    range: { from: from ?? null, to: to ?? null },
    decisions: rows.map((r) => ({ ...r.entry, recordHash: r.record_hash })),
    latestAnchor: anchor ?? null,
    howToVerify: "Recompute each recordHash as SHA-256(JCS(entry without recordHash) || prevHash bytes); compare the chain head with the RegisterData payload of the anchor transaction on CCDExplorer.",
    disclosure: "This file identifies the owner by Concordium account only. The person's identity can be disclosed only through the identity provider's legal process.",
  };
  const json = canonicalize(file);
  const digest = await sha256Hex(new TextEncoder().encode(json));
  await q("insert into incidents (id, site_id, owner_account, created_by, from_time, to_time, file_sha256, file_json) values ($1,$2,$3,$4,$5,$6,$7,$8)", [
    uuidv7(), siteId, owner, createdBy, from ?? null, to ?? null, digest, json,
  ]);
  return { json, digest };
}
