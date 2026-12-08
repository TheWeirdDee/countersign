import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { q } from "@countersign/db";
import { McpClient, networkFromEnv } from "@countersign/core";
import { nodeSafeFetch } from "@countersign/verify/node";

/** The Concordium network this deployment reads (CONCORDIUM_NETWORK; testnet by default). */
const NET = networkFromEnv();
/**
 * Agent-owner sessions. The owner proves control of a Concordium account by signing a one-time message with the
 * Browser Wallet (signMessage); the console checks it against the account's on-chain credential keys. No password,
 * no personal data: the session holds only the account address.
 */
const COOKIE = "cs_owner";
const CHALLENGE_COOKIE = "cs_owner_challenge";
const TTL_S = 8 * 3600;
const ACCOUNT_RE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

function secret() {
  const e = process.env;
  const s = e.OWNER_SESSION_SECRET || e.IP_HASH_SALT || e.CRON_SECRET;
  if (s) return s;
  // Last resort: a key derived from the (secret) database URL, so a deployment works without one more variable.
  if (e.DATABASE_URL) return createHmac("sha256", "countersign-owner-session").update(e.DATABASE_URL).digest("base64url");
  throw new Error("OWNER_SESSION_SECRET is not configured");
}
const mac = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");
function seal(v: string) {
  return `${v}.${mac(v)}`;
}
function unseal(token: string | undefined): string | null {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const v = token.slice(0, i);
  const a = Buffer.from(token.slice(i + 1));
  const b = Buffer.from(mac(v));
  return a.length === b.length && timingSafeEqual(a, b) ? v : null;
}

export function challengeMessage(nonce: string, issuedAt: string) {
  return `Sign in to Countersign as the owner of this account.\n\nThis proves you control the account. It is not a transaction and costs nothing.\n\nNonce: ${nonce}\nIssued: ${issuedAt}`;
}

export async function newChallenge() {
  const nonce = randomBytes(16).toString("hex");
  const issuedAt = new Date().toISOString();
  (await cookies()).set(CHALLENGE_COOKIE, seal(`${nonce}|${issuedAt}`), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 600 });
  return challengeMessage(nonce, issuedAt);
}

async function grpc() {
  const { grpcClient } = await import("@countersign/agent/concordium");
  return grpcClient();
}

/** Verify a Browser Wallet signMessage signature over the pending challenge and start an owner session. */
export async function signIn(account: string, signature: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!ACCOUNT_RE.test(account)) return { ok: false, error: "That isn't a Concordium account address." };
  const jar = await cookies();
  const pending = unseal(jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete(CHALLENGE_COOKIE);
  if (!pending) return { ok: false, error: "The sign-in request expired. Try again." };
  const [nonce, issuedAt] = pending.split("|");
  if (Date.now() - Date.parse(issuedAt!) > 10 * 60_000) return { ok: false, error: "The sign-in request expired. Try again." };
  const sdk = await import("@concordium/web-sdk");
  try {
    const info = await (await grpc()).getAccountInfo(sdk.AccountAddress.fromBase58(account));
    const ok = await sdk.verifyMessageSignature(challengeMessage(nonce!, issuedAt!), signature as never, info);
    if (!ok) return { ok: false, error: "The signature doesn't match this account." };
  } catch (e) {
    return { ok: false, error: `Couldn't check the signature: ${(e as Error).message}` };
  }
  const exp = Math.floor(Date.now() / 1000) + TTL_S;
  jar.set(COOKIE, seal(`${account}|${exp}`), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: TTL_S });
  return { ok: true };
}

export async function currentOwner(): Promise<string | null> {
  const v = unseal((await cookies()).get(COOKIE)?.value);
  if (!v) return null;
  const [account, exp] = v.split("|");
  return account && Number(exp) > Date.now() / 1000 ? account : null;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}

/** Fetch a URL an owner or the chain gave us: https only, no redirects, no private addresses, 64 KB, 5 s. */
export async function fetchUntrusted(url: string): Promise<{ status: number; text: string }> {
  const r = await nodeSafeFetch(url, { maxBytes: 64 * 1024, timeoutMs: 5000, accept: "application/json" });
  return { status: r.status, text: new TextDecoder().decode(r.body) };
}

/* ---------- registry reads for the owner's view ---------- */

let mcp: McpClient | undefined;
export function registry() {
  mcp ??= new McpClient(process.env.CONCORDIUM_MCP_URL);
  return mcp;
}

export interface OwnerAgent {
  tokenId: string;
  tokenAddress: string;
  name: string | null;
  agentUri: string | null;
  status: string;
  agentWallet: string | null;
  badgeValid: boolean | null;
  badgeIssue: string | null;
}

/** Every CIS-8004 agent the account owns, with a live badge check each (Agent Registry MCP, indexer-backed). */
export async function ownerAgents(account: string): Promise<{ agents: OwnerAgent[]; error?: string }> {
  const { result, error } = await registry().call("agents_by_owner", { network: NET.network, owner_account: account });
  if (error) return { agents: [], error };
  const list: any[] = Array.isArray(result) ? result : ((result as any)?.agents ?? []);
  const sdk = await import("@concordium/web-sdk");
  const contract = sdk.ContractAddress.create(BigInt(NET.cis8004.index), BigInt(NET.cis8004.subindex));
  const addressOf = (tokenId: string) => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(tokenId));
    return sdk.tokenAddressToBase58({ contract, id: b.toString("hex") });
  };
  const agents = await Promise.all(
    list.map(async (a): Promise<OwnerAgent> => {
      const tokenAddress = String(a.token_address ?? (a.token_id != null ? addressOf(String(a.token_id)) : ""));
      const badge = tokenAddress ? (await registry().call("check_badge", { network: NET.network, id: tokenAddress })).result as any : null;
      let name: string | null = null;
      if (a.agent_uri) {
        try {
          name = (JSON.parse((await fetchUntrusted(String(a.agent_uri))).text) as { name?: string }).name ?? null;
        } catch {}
      }
      return {
        tokenId: String(a.token_id ?? a.token_id_u64 ?? ""),
        tokenAddress,
        name,
        agentUri: a.agent_uri ?? null,
        status: String(a.status ?? ""),
        agentWallet: a.agent_wallet ?? null,
        badgeValid: badge ? badge.badge_valid === true : null,
        badgeIssue: badge && badge.badge_valid !== true ? String(badge.issues?.find((i: any) => i.severity === "error")?.message ?? "badge not valid") : null,
      };
    }),
  );
  return { agents };
}

export interface InboxRow {
  id: string;
  site: string;
  siteName: string;
  isDemo: boolean;
  receivedAt: string;
  agent: string | null;
  method: string;
  path: string;
  status: number;
  reason: string;
  ruleName: string | null;
}

/** Refused requests from this owner's agents, across every site that runs Countersign on this console. */
export async function ownerInbox(account: string, days = 7): Promise<InboxRow[]> {
  const rows = await q<{ id: string; slug: string; name: string; is_demo: boolean; received_at: Date; entry: any; http_status: number; reason: string }>(
    `select d.id, s.slug, s.name, s.is_demo, d.received_at, d.entry, d.http_status, d.reason
       from decisions d join sites s on s.id = d.site_id
      where d.owner_account = $1 and d.http_status >= 400 and d.received_at > now() - make_interval(days => $2)
      order by d.received_at desc limit 100`,
    [account, days],
  );
  return rows.map((r) => ({
    id: r.id,
    site: r.slug,
    siteName: r.name,
    isDemo: r.is_demo,
    receivedAt: new Date(r.received_at).toISOString(),
    agent: r.entry?.agent?.name ?? r.entry?.agent?.tokenAddress ?? null,
    method: r.entry?.request?.method ?? "",
    path: r.entry?.request?.path ?? "",
    status: r.http_status,
    reason: r.reason,
    ruleName: r.entry?.ruleName ?? null,
  }));
}
