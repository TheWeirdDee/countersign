import { verifySignature, isSignatureError } from "http-message-sig";
import { parseDictionary, parseItem } from "structured-headers";
import { sha256Hex } from "./b64";
import { contentDigestMatches } from "./digest";
import { DirectoryError, fetchDirectory, type Directory } from "./directory";
import { FetchBlockedError, type SafeFetch } from "./fetcher";
import { importPublic, publicKeyHex, type Ed25519PublicJwk } from "./jwk";
import { UNVERIFIED_REASONS, type ReasonCode } from "./reasons";
import { RegistryUnavailableError, type AgentRecord, type NetworkConfig, type RegistryReader } from "./registry/types";
import { WEB_BOT_AUTH_TAG } from "./sign";

export type Outcome = "verified" | "invalid" | "unverified";
export type CheckName = "signature" | "key_directory" | "key_bound" | "agent_registered" | "owner_matches" | "agent_card" | "badge";
export const CHECK_ORDER: CheckName[] = ["signature", "key_directory", "key_bound", "agent_registered", "owner_matches", "agent_card", "badge"];
export const CHECK_LABELS: Record<CheckName, string> = {
  signature: "Signature",
  key_directory: "Key directory",
  key_bound: "Key bound to owner (CIS-8)",
  agent_registered: "Agent registered (CIS-8004)",
  owner_matches: "Owner matches",
  agent_card: "Agent Card hash",
  badge: "Badge",
};

export interface Check {
  step: CheckName;
  ok: boolean;
  source: "local" | "mcp" | "grpc" | "cache" | "directory" | "card";
  ms: number;
  detail?: string;
}

export interface SignatureInfo {
  label: string;
  keyid: string;
  signatureAgent: string;
  created: number;
  expires: number;
  nonce: string;
}

export interface ResolvedAgent {
  owner: string;
  agent: AgentRecord & { name?: string; cardSha256: string };
}

export interface VerifyResult {
  outcome: Outcome;
  reason: ReasonCode;
  checks: Check[];
  signature?: SignatureInfo;
  resolved?: ResolvedAgent;
  stale?: boolean;
  totalMs: number;
  /** Raw Signature* headers with signature bytes truncated (PRD §17.5). */
  rawSignatureHeaders?: Record<string, string>;
}

export interface IncomingRequest {
  method: string;
  url: string;
  headers: Headers;
  body?: Uint8Array;
}

/** Atomic nonce consumption: returns true if the nonce was fresh and is now recorded. */
export interface NonceStore {
  consume(siteId: string, keyid: string, nonce: string, expiresAt: number): Promise<boolean>;
}

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  storedAt: number;
}
export interface KV<T> {
  get(key: string): Promise<CacheEntry<T> | undefined>;
  set(key: string, entry: CacheEntry<T>): Promise<void>;
  delete(key: string): Promise<void>;
}
export class MemoryKV<T> implements KV<T> {
  private m = new Map<string, CacheEntry<T>>();
  constructor(private readonly max = 5000) {}
  async get(k: string) {
    return this.m.get(k);
  }
  async set(k: string, e: CacheEntry<T>) {
    if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value as string);
    this.m.set(k, e);
  }
  async delete(k: string) {
    this.m.delete(k);
  }
  keys() {
    return [...this.m.keys()];
  }
}

export type ResolutionFailure = Extract<
  ReasonCode,
  "unbound_key" | "no_agent" | "owner_mismatch" | "agent_revoked" | "card_unreachable" | "card_mismatch" | "card_signature_agent_mismatch" | "badge_invalid"
>;
export interface CachedResolution {
  ok: boolean;
  reason: ResolutionFailure | "ok";
  resolved?: ResolvedAgent;
  checks: Check[];
}

export interface VerifyConfig {
  siteId: string;
  maxValiditySeconds: number;
  skewSeconds: number;
  cacheTtlSeconds: number;
  failureMode: "fail_closed" | "allow_cached";
  production: boolean;
}

export interface VerifyDeps {
  network: NetworkConfig;
  /** Primary reader first; later readers are fallbacks used once when the previous one is unavailable. */
  readers: RegistryReader[];
  fetcher: SafeFetch;
  nonces: NonceStore;
  directories: KV<Directory | { error: string; reason: DirectoryError["reason"] }>;
  resolutions: KV<CachedResolution>;
  now?: () => number;
}

export const DEFAULT_CONFIG: Omit<VerifyConfig, "siteId"> = {
  maxValiditySeconds: 300,
  skewSeconds: 5,
  cacheTtlSeconds: 60,
  failureMode: "fail_closed",
  production: true,
};

/** Refusal reasons that come from an index lookup and are confirmed on the next reader before they stand. */
const CONFIRM_ON_NEXT_READER = new Set<string>(["unbound_key", "no_agent"]);
const NEGATIVE_TTL_S = 30; // ≤ 300 s per draft-01 §C.5; short so a fresh binding is seen quickly
const STALE_WINDOW_S = 600;
const CARD_MAX_BYTES = 256 * 1024;

function truncateSig(v: string): string {
  return v.replace(/:([A-Za-z0-9+/=]{16,}):/g, (_m, b: string) => `:${b.slice(0, 8)}…${b.slice(-4)}:`);
}

/** RFC 3986 normalisation for comparing the card's web-bot-auth endpoint with the Signature-Agent URL. */
export function normaliseUrl(u: string): string {
  const x = new URL(u);
  x.hash = "";
  let s = x.toString();
  if (x.pathname === "/" && !x.search) s = s.replace(/\/$/, "");
  return s;
}

/** Find the card's web-bot-auth service endpoint (ERC-8004 `services[]` or the badge's `services` map). */
export function cardWebBotAuthEndpoints(card: any): string[] {
  const out: string[] = [];
  if (Array.isArray(card?.services))
    for (const s of card.services) if (s?.name === "web-bot-auth" && typeof s.endpoint === "string") out.push(s.endpoint);
  const exts = card?.capabilities?.extensions;
  if (Array.isArray(exts))
    for (const e of exts) {
      const svc = e?.params?.services;
      if (svc && typeof svc["web-bot-auth"] === "string") out.push(svc["web-bot-auth"]);
    }
  return out;
}

class Fail extends Error {
  constructor(public readonly reason: ReasonCode, msg?: string) {
    super(msg ?? reason);
  }
}

function sfString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export async function verifyRequest(req: IncomingRequest, cfg: VerifyConfig, deps: VerifyDeps): Promise<VerifyResult> {
  const t0 = performance.now();
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const checks: Check[] = [];
  const done = (outcome: Outcome, reason: ReasonCode, extra: Partial<VerifyResult> = {}): VerifyResult => ({
    outcome,
    reason,
    checks,
    totalMs: Math.round(performance.now() - t0),
    ...extra,
  });
  const failOutcome = (r: ReasonCode): Outcome => (UNVERIFIED_REASONS.has(r) ? "unverified" : "invalid");

  const sigH = req.headers.get("signature");
  const inputH = req.headers.get("signature-input");
  const agentH = req.headers.get("signature-agent");
  const raw: Record<string, string> = {};
  if (sigH) raw["signature"] = truncateSig(sigH);
  if (inputH) raw["signature-input"] = inputH;
  if (agentH) raw["signature-agent"] = agentH;

  // Step 0: presence
  if (!sigH && !inputH && !agentH) return done("unverified", "unsigned");
  const sigStart = performance.now();
  const sigFail = (reason: ReasonCode, detail: string, extra: Partial<VerifyResult> = {}) => {
    checks.push({ step: "signature", ok: false, source: "local", ms: Math.round(performance.now() - sigStart), detail });
    return done(failOutcome(reason), reason, { rawSignatureHeaders: raw, ...extra });
  };
  if (!sigH || !inputH || !agentH) return sigFail("malformed_signature", "Signature, Signature-Input and Signature-Agent must all be present");

  // Step 1: parse, select the first label tagged web-bot-auth
  let inputs: ReturnType<typeof parseDictionary>;
  try {
    inputs = parseDictionary(inputH);
    parseDictionary(sigH);
  } catch (e) {
    return sigFail("malformed_signature", `structured field parse error: ${(e as Error).message}`);
  }
  let label: string | undefined;
  for (const [l, member] of inputs) {
    const params = member[1];
    if (Array.isArray(member[0]) && params.get("tag") === WEB_BOT_AUTH_TAG) {
      label = l;
      break;
    }
  }
  if (!label) return sigFail("tag_mismatch", 'no signature label has tag="web-bot-auth"');
  const [items, params] = inputs.get(label)!;
  const comps = (items as Array<[unknown, Map<string, unknown>]>).map(([name, p]) => ({ name: String(name), params: p }));
  const has = (n: string) => comps.some((c) => c.name === n && c.params.size === 0);

  // Step 2: required shape
  const url = new URL(req.url);
  const coversAgent = comps.some((c) => c.name === "signature-agent" && c.params.get("key") === label && c.params.size === 1);
  if (!has("@authority") || !has("@method") || !has("@path") || !coversAgent)
    return sigFail("missing_component", "must cover @authority, @method, @path and signature-agent;key=<label>");
  if (url.search && !has("@query")) return sigFail("missing_component", "request has a query string that the signature doesn't cover (@query)");
  const digestH = req.headers.get("content-digest");
  const hasBody = !!req.body && req.body.length > 0;
  if ((digestH || hasBody) && !has("content-digest"))
    return sigFail("missing_component", "request body must be bound with a covered Content-Digest");
  if (hasBody && (!digestH || !(await contentDigestMatches(digestH, req.body!))))
    return sigFail("missing_component", "Content-Digest doesn't match the body");
  const alg = params.get("alg");
  if (alg !== "ed25519") return sigFail("unsupported_alg", `alg=${String(alg ?? "(missing)")}`);
  const created = params.get("created");
  const expires = params.get("expires");
  const keyid = sfString(params.get("keyid"));
  const nonce = sfString(params.get("nonce"));
  if (typeof created !== "number" || typeof expires !== "number" || !keyid)
    return sigFail("malformed_signature", "created, expires and keyid are required");
  if (!nonce) return sigFail("nonce_missing", "nonce parameter missing");

  // Step 3: Signature-Agent
  let signatureAgent: string | undefined;
  try {
    const dict = parseDictionary(agentH);
    const m = dict.get(label);
    if (m && typeof m[0] === "string" && m[1].size === 0) signatureAgent = m[0];
  } catch {
    try {
      const [v, p] = parseItem(agentH);
      if (typeof v === "string" && p.size === 0) signatureAgent = v; // legacy bare string (draft allows verifiers to accept)
    } catch {
      /* fallthrough */
    }
  }
  if (!signatureAgent) return sigFail("signature_agent_invalid", "no usable Signature-Agent member for the signature label");
  try {
    const sa = new URL(signatureAgent);
    if (sa.protocol !== "https:") throw new Error("not https");
  } catch {
    return sigFail("signature_agent_invalid", "Signature-Agent must be an absolute https URL");
  }
  const sigInfo: SignatureInfo = { label, keyid, signatureAgent, created, expires, nonce };

  // Step 4: freshness
  if (created > now + cfg.skewSeconds) return sigFail("not_yet_valid", `created ${created} > now ${now}`, { signature: sigInfo });
  if (expires <= now - cfg.skewSeconds) return sigFail("expired", `expired at ${expires}`, { signature: sigInfo });
  if (expires - created > cfg.maxValiditySeconds)
    return sigFail("validity_too_long", `validity ${expires - created}s > ${cfg.maxValiditySeconds}s`, { signature: sigInfo });

  // Step 6: key directory (cached; a failed refresh never evicts a good entry)
  const dirStart = performance.now();
  const dirUrl = new URL(signatureAgent);
  dirUrl.search = ""; // draft-01 §5.5: the identifier discards any query
  const dirKey = dirUrl.toString();
  let directory: Directory | undefined;
  let dirSource: Check["source"] = "directory";
  const cachedDir = await deps.directories.get(dirKey);
  if (cachedDir && cachedDir.expiresAt > now) {
    dirSource = "cache";
    if ("error" in cachedDir.value) {
      checks.push({ step: "key_directory", ok: false, source: "cache", ms: 0, detail: cachedDir.value.error });
      return done(failOutcome(cachedDir.value.reason), cachedDir.value.reason, { signature: sigInfo, rawSignatureHeaders: raw });
    }
    directory = cachedDir.value;
  } else {
    try {
      directory = await fetchDirectory(dirKey, deps.fetcher, { now, production: cfg.production });
      await deps.directories.set(dirKey, { value: directory, storedAt: now, expiresAt: now + directory.maxAgeS });
    } catch (e) {
      const de = e instanceof DirectoryError ? e : new DirectoryError("directory_unreachable", (e as Error).message, true);
      if (cachedDir && !("error" in cachedDir.value) && de.transient) {
        directory = cachedDir.value; // stale-if-error
        dirSource = "cache";
      } else {
        if (!de.transient) await deps.directories.set(dirKey, { value: { error: de.message, reason: de.reason }, storedAt: now, expiresAt: now + NEGATIVE_TTL_S });
        checks.push({ step: "key_directory", ok: false, source: "directory", ms: Math.round(performance.now() - dirStart), detail: `${de.reason}: ${de.message}` });
        return done(failOutcome(de.reason), de.reason, { signature: sigInfo, rawSignatureHeaders: raw });
      }
    }
  }
  const jwk: Ed25519PublicJwk | undefined = directory.keys.get(keyid);
  const dirMs = Math.round(performance.now() - dirStart);
  if (!jwk) {
    checks.push({ step: "key_directory", ok: false, source: dirSource, ms: dirMs, detail: `keyid ${keyid} not in ${dirKey}` });
    return done("invalid", "key_not_in_directory", { signature: sigInfo, rawSignatureHeaders: raw });
  }
  if (!directory.signedKeyids.has(keyid)) {
    checks.push({ step: "key_directory", ok: false, source: dirSource, ms: dirMs, detail: "no valid directory response signature for this key" });
    return done("invalid", "directory_signature_invalid", { signature: sigInfo, rawSignatureHeaders: raw });
  }

  // Step 7: the request signature (RFC 9421 base via http-message-sig, Ed25519 via WebCrypto)
  const verifyStart = performance.now();
  try {
    const key = await importPublic(jwk);
    await verifySignature(
      { kind: "request", method: req.method.toUpperCase(), targetUri: req.url, fields: [...req.headers.entries()].map(([name, value]) => ({ name, value })) },
      {
        label,
        policy: { algorithms: ["ed25519"], requiredComponents: [], requiredParameters: ["created", "expires", "keyid", "tag"], now, clockSkew: cfg.skewSeconds, maxAge: 86400 },
        resolveVerifier: () => ({ algorithm: "ed25519", verify: async (d: Uint8Array, s: Uint8Array) => crypto.subtle.verify("Ed25519", key, s as BufferSource, d as BufferSource) }),
      },
    );
  } catch (e) {
    if (!isSignatureError(e)) throw e;
    checks.push({ step: "signature", ok: false, source: "local", ms: Math.round(performance.now() - verifyStart), detail: e.message });
    checks.push({ step: "key_directory", ok: true, source: dirSource, ms: dirMs, detail: `key ${keyid.slice(0, 8)}… found; directory signature valid` });
    return done("invalid", "bad_signature", { signature: sigInfo, rawSignatureHeaders: raw });
  }
  checks.push({ step: "signature", ok: true, source: "local", ms: Math.round(performance.now() - sigStart), detail: `ed25519 over ${comps.map((c) => c.name).join(" ")}` });
  checks.push({ step: "key_directory", ok: true, source: dirSource, ms: dirMs, detail: `key ${keyid.slice(0, 8)}… found; directory signature valid` });

  // Step 5 (after cryptographic verification, so forged requests can't burn nonces): replay
  const fresh = await deps.nonces.consume(cfg.siteId, keyid, nonce, expires + cfg.skewSeconds);
  if (!fresh) return done("invalid", "replayed", { signature: sigInfo, rawSignatureHeaders: raw });

  // Step 8: Concordium resolution, cached per (directory URL, keyid)
  const resKey = `${dirKey} ${keyid}`;
  const cached = await deps.resolutions.get(resKey);
  if (cached && cached.expiresAt > now) {
    for (const c of cached.value.checks) checks.push({ ...c, source: "cache", ms: 0 });
    const r = cached.value.reason;
    return done(r === "ok" ? "verified" : "invalid", r, { signature: sigInfo, resolved: cached.value.resolved, rawSignatureHeaders: raw });
  }
  let resolution: CachedResolution | undefined;
  let lastErr: unknown;
  for (const [i, reader] of deps.readers.entries()) {
    try {
      const r = await resolve(jwk, signatureAgent, reader, deps, now);
      resolution = r;
      // "Not found" from an indexed reader can be a transient gap in the index, not the chain's answer. Before
      // refusing, ask the next reader (a direct chain read); its answer, either way, is the one recorded.
      if (!r.ok && CONFIRM_ON_NEXT_READER.has(r.reason) && i < deps.readers.length - 1) continue;
      break;
    } catch (e) {
      if (!(e instanceof RegistryUnavailableError)) throw e;
      lastErr = e;
    }
  }
  if (!resolution) {
    if (cfg.failureMode === "allow_cached" && cached && cached.value.ok && now - cached.storedAt <= STALE_WINDOW_S) {
      for (const c of cached.value.checks) checks.push({ ...c, source: "cache", ms: 0 });
      return done("verified", "ok", { signature: sigInfo, resolved: cached.value.resolved, stale: true, rawSignatureHeaders: raw });
    }
    checks.push({ step: "key_bound", ok: false, source: deps.readers[0]?.source ?? "mcp", ms: 0, detail: `registry unavailable: ${(lastErr as Error)?.message ?? "no reader"}` });
    return done("unverified", "registry_unavailable", { signature: sigInfo, rawSignatureHeaders: raw });
  }
  const ttl = resolution.ok ? cfg.cacheTtlSeconds : NEGATIVE_TTL_S;
  await deps.resolutions.set(resKey, { value: resolution, storedAt: now, expiresAt: now + ttl });
  checks.push(...resolution.checks);
  return done(resolution.ok ? "verified" : "invalid", resolution.reason, { signature: sigInfo, resolved: resolution.resolved, rawSignatureHeaders: raw });
}

/** Walk key → account → agent → owner → card → badge. Throws RegistryUnavailableError on transport failure. */
export async function resolve(
  jwk: Ed25519PublicJwk,
  signatureAgent: string,
  reader: RegistryReader,
  deps: Pick<VerifyDeps, "network" | "fetcher">,
  _now: number,
): Promise<CachedResolution> {
  const checks: Check[] = [];
  const key = { namespace: deps.network.keyNamespace, key_type: "ed25519" as const, public_key_hex: publicKeyHex(jwk) };
  const timed = async <T>(fn: () => Promise<T>): Promise<[T, number]> => {
    const s = performance.now();
    const v = await fn();
    return [v, Math.round(performance.now() - s)];
  };
  const fail = (reason: ResolutionFailure): CachedResolution => ({ ok: false, reason, checks });

  const [binding, ms1] = await timed(() => reader.ownerOfKey(key));
  if (!binding) {
    checks.push({ step: "key_bound", ok: false, source: reader.source, ms: ms1, detail: `owner_of_key(${key.public_key_hex.slice(0, 12)}…) → null` });
    return fail("unbound_key");
  }
  const account = binding.account;
  checks.push({ step: "key_bound", ok: true, source: reader.source, ms: ms1, detail: `owner_of_key → ${account}` });

  const [byRef, ms2] = await timed(() => reader.agentByExternalReference(key));
  if (!byRef) {
    checks.push({ step: "agent_registered", ok: false, source: reader.source, ms: ms2, detail: "agent_by_external_reference → null" });
    return fail("no_agent");
  }
  // Fresh per-token read for owner and status (the reference index may lag a transfer or revoke)
  const [rec0, ms3] = await timed(() => reader.agentOf(byRef.tokenId));
  const rec = rec0 ?? byRef;
  const active = rec.status === "Active";
  checks.push({
    step: "agent_registered",
    ok: active,
    source: reader.source,
    ms: ms2 + ms3,
    detail: `token ${rec.tokenId} (${rec.tokenAddress || byRef.tokenAddress}) status ${rec.status}`,
  });
  if (rec.owner !== account) {
    checks.push({ step: "owner_matches", ok: false, source: reader.source, ms: 0, detail: `agent owner ${rec.owner} ≠ key binder ${account}` });
    return fail("owner_mismatch");
  }
  if (!active) return fail("agent_revoked");
  checks.push({ step: "owner_matches", ok: true, source: reader.source, ms: 0, detail: `agent owner = key binder = ${account}` });

  // Agent Card: fetch the exact bytes ourselves and hash them
  const cardStart = performance.now();
  if (!rec.agentUri) {
    checks.push({ step: "agent_card", ok: false, source: "card", ms: 0, detail: "agent has no agent_uri" });
    return fail("card_unreachable");
  }
  let cardBytes: Uint8Array;
  try {
    const r = await deps.fetcher(rec.agentUri, { maxBytes: CARD_MAX_BYTES, timeoutMs: 3000, accept: "application/json" });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    cardBytes = r.body;
  } catch (e) {
    const transient = !(e instanceof FetchBlockedError);
    checks.push({ step: "agent_card", ok: false, source: "card", ms: Math.round(performance.now() - cardStart), detail: `fetch ${rec.agentUri}: ${(e as Error).message}${transient ? "" : " (blocked)"}` });
    return fail("card_unreachable");
  }
  const cardSha = await sha256Hex(cardBytes);
  const cardMs = Math.round(performance.now() - cardStart);
  if (!rec.metadataHashHex || cardSha !== rec.metadataHashHex.toLowerCase()) {
    checks.push({ step: "agent_card", ok: false, source: "card", ms: cardMs, detail: `sha256 ${cardSha.slice(0, 16)}… ≠ on-chain ${String(rec.metadataHashHex).slice(0, 16)}…` });
    return fail("card_mismatch");
  }
  let card: any;
  try {
    card = JSON.parse(new TextDecoder().decode(cardBytes));
  } catch {
    checks.push({ step: "agent_card", ok: false, source: "card", ms: cardMs, detail: "card is not JSON" });
    return fail("card_mismatch");
  }
  const endpoints = cardWebBotAuthEndpoints(card);
  const want = normaliseUrl(signatureAgent);
  if (!endpoints.some((e) => { try { return normaliseUrl(e) === want; } catch { return false; } })) {
    checks.push({ step: "agent_card", ok: false, source: "card", ms: cardMs, detail: `card web-bot-auth service ${endpoints[0] ?? "(none)"} ≠ ${signatureAgent}` });
    return fail("card_signature_agent_mismatch");
  }
  checks.push({ step: "agent_card", ok: true, source: "card", ms: cardMs, detail: `sha256 ${cardSha.slice(0, 16)}… matches on-chain hash; names this key directory` });

  const tokenAddress = rec.tokenAddress || byRef.tokenAddress;
  const [badge, ms5] = await timed(() => reader.checkBadge(tokenAddress));
  checks.push({ step: "badge", ok: badge.ok, source: reader.source, ms: ms5, detail: badge.detail });
  const resolved: ResolvedAgent = {
    owner: account,
    agent: { ...rec, tokenAddress, name: typeof card?.name === "string" ? card.name : undefined, cardSha256: cardSha },
  };
  if (!badge.ok) return { ok: false, reason: "badge_invalid", resolved, checks };
  return { ok: true, reason: "ok", resolved, checks };
}
