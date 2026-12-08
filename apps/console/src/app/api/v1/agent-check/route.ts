import { DEFAULT_MCP_URL, fetchDirectory, jwkThumbprint, McpClient, McpRegistryReader, resolve, networkFromEnv, type Check } from "@countersign/core";
import { REASONS } from "@countersign/core/reasons";
import { nodeSafeFetch } from "@countersign/verify/node";
import { callerIpHash } from "@/lib/ip";
import { q1 } from "@countersign/db";

/** The Concordium network this deployment reads (CONCORDIUM_NETWORK; testnet by default). */
const NET = networkFromEnv();
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Agent setup check: runs the same directory and registry checks a site would, without a signed request. */
export async function POST(req: Request) {
  const { signatureAgent } = (await req.json().catch(() => ({}))) as { signatureAgent?: string };
  let url: URL;
  try {
    url = new URL(String(signatureAgent));
    if (url.protocol !== "https:") throw new Error();
  } catch {
    return Response.json({ error: "Enter your key directory's https URL" }, { status: 400 });
  }
  const ip = await callerIpHash();
  const recent = await q1<{ n: string }>("select count(*)::text as n from demo_runs where scenario = 'agent-check' and ip_hash is not distinct from $1 and started_at > now() - interval '1 minute'", [ip]).catch(() => undefined);
  if (Number(recent?.n ?? 0) >= 6) return Response.json({ error: "Too many checks; wait a minute." }, { status: 429 });
  await q1("insert into demo_runs (id, scenario, ip_hash, status, finished_at) values (gen_random_uuid(), 'agent-check', $1, 'done', now())", [ip]).catch(() => undefined);

  const checks: Check[] = [];
  const t0 = performance.now();
  let dir;
  try {
    dir = await fetchDirectory(url.toString(), nodeSafeFetch, { production: true });
  } catch (e) {
    const reason = (e as { reason?: string }).reason ?? "directory_unreachable";
    checks.push({ step: "key_directory", ok: false, source: "directory", ms: Math.round(performance.now() - t0), detail: (e as Error).message });
    return Response.json({ ok: false, reason, title: (REASONS as Record<string, { title: string }>)[reason]?.title, checks });
  }
  const [kid, jwk] = [...dir.keys.entries()][0] ?? [];
  if (!jwk || !kid) return Response.json({ ok: false, reason: "directory_invalid", checks });
  const signed = dir.signedKeyids.has(kid);
  checks.push({ step: "key_directory", ok: signed, source: "directory", ms: Math.round(performance.now() - t0), detail: `${dir.keys.size} key(s); key ${kid}${signed ? " signed the directory" : " did not sign the directory"}` });
  if (!signed) return Response.json({ ok: false, reason: "directory_signature_invalid", title: REASONS.directory_signature_invalid.title, checks });
  const reader = new McpRegistryReader(NET, new McpClient(process.env.CONCORDIUM_MCP_URL ?? DEFAULT_MCP_URL));
  try {
    const r = await resolve(jwk, url.toString(), reader, { network: NET, fetcher: nodeSafeFetch }, Math.floor(Date.now() / 1000));
    checks.push(...r.checks);
    const reason = r.ok ? "ok" : r.reason;
    return Response.json({ ok: r.ok, reason, title: (REASONS as Record<string, { title: string; detail: string }>)[reason]?.title, detail: (REASONS as Record<string, { detail: string }>)[reason]?.detail, keyid: await jwkThumbprint(jwk), checks });
  } catch (e) {
    return Response.json({ ok: false, reason: "registry_unavailable", title: REASONS.registry_unavailable.title, checks, error: (e as Error).message });
  }
}
