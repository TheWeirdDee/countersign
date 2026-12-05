import { verifySignature, isSignatureError } from "http-message-sig";
import { parseDictionary } from "structured-headers";
import { contentDigestMatches } from "./digest";
import { importPublic, jwkThumbprint, RFC9421_TEST_KEY_X, type Ed25519PublicJwk } from "./jwk";
import { DIRECTORY_MEDIA_TYPE, DIRECTORY_TAG } from "./sign";
import { FetchBlockedError, type SafeFetch } from "./fetcher";

export const DIRECTORY_MAX_BYTES = 64 * 1024;
export const DIRECTORY_MAX_KEYS = 16;
export const DIRECTORY_TIMEOUT_MS = 3000;

export type DirectoryFailure = "directory_unreachable" | "directory_invalid" | "directory_signature_invalid";

export interface Directory {
  url: string;
  keys: Map<string, Ed25519PublicJwk>;
  /** keyids whose own Appendix B.1 directory signature verified over this exact body. */
  signedKeyids: Set<string>;
  maxAgeS: number;
  fetchedAt: number;
}

export class DirectoryError extends Error {
  constructor(public readonly reason: DirectoryFailure, message: string, public readonly transient = false) {
    super(message);
  }
}

function maxAge(cacheControl: string | null): number {
  const m = cacheControl?.match(/max-age=(\d+)/i);
  const v = m ? Number(m[1]) : 60;
  return Math.min(3600, Math.max(60, v));
}

/** Fetch and validate an agent's key directory (draft-01 §5.5, Appendix B.1). */
export async function fetchDirectory(
  url: string,
  fetcher: SafeFetch,
  opts: { now?: number; production?: boolean } = {},
): Promise<Directory> {
  let res;
  try {
    res = await fetcher(url, { maxBytes: DIRECTORY_MAX_BYTES, timeoutMs: DIRECTORY_TIMEOUT_MS, accept: DIRECTORY_MEDIA_TYPE });
  } catch (e) {
    const blocked = e instanceof FetchBlockedError;
    throw new DirectoryError("directory_unreachable", (e as Error).message, !blocked);
  }
  if (res.status !== 200) throw new DirectoryError("directory_unreachable", `HTTP ${res.status}`, res.status >= 500);
  const ct = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (ct !== DIRECTORY_MEDIA_TYPE) throw new DirectoryError("directory_invalid", `content-type ${ct || "(none)"}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(res.body));
  } catch {
    throw new DirectoryError("directory_invalid", "body is not JSON");
  }
  const keysIn = (parsed as { keys?: unknown }).keys;
  if (!Array.isArray(keysIn) || keysIn.length === 0 || keysIn.length > DIRECTORY_MAX_KEYS)
    throw new DirectoryError("directory_invalid", "not a JWK Set with 1-16 keys");
  const keys = new Map<string, Ed25519PublicJwk>();
  for (const k of keysIn) {
    const j = k as Record<string, unknown>;
    if (j.kty !== "OKP" || j.crv !== "Ed25519" || typeof j.x !== "string") continue; // other key types are ignored
    if ("d" in j) throw new DirectoryError("directory_invalid", "directory publishes a private key");
    if (opts.production && j.x === RFC9421_TEST_KEY_X) continue;
    const kid = await jwkThumbprint(j as unknown as Ed25519PublicJwk);
    keys.set(kid, { kty: "OKP", crv: "Ed25519", x: j.x, kid });
  }
  if (keys.size === 0) throw new DirectoryError("directory_invalid", "no usable Ed25519 keys");

  // Appendix B.1: content-digest must match, each signature covers "@authority";req + content-digest.
  const signedKeyids = new Set<string>();
  const digest = res.headers.get("content-digest");
  const sigInput = res.headers.get("signature-input");
  const sigHeader = res.headers.get("signature");
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (digest && sigInput && sigHeader && (await contentDigestMatches(digest, res.body))) {
    let labels: string[] = [];
    try {
      labels = [...parseDictionary(sigInput).keys()];
    } catch {
      labels = [];
    }
    const fields = [...res.headers.entries()].map(([name, value]) => ({ name, value }));
    for (const label of labels) {
      try {
        const v = await verifySignature(
          { kind: "response", status: 200, fields, request: { kind: "request", method: "GET", targetUri: url, fields: [] } },
          {
            label,
            policy: { algorithms: ["ed25519"], requiredComponents: ["content-digest"], requiredParameters: ["created", "expires", "keyid", "tag"], now, clockSkew: 5, maxAge: 86400 * 7 },
            resolveVerifier: async (cand) => {
              if (cand.parameters.tag !== DIRECTORY_TAG) throw new Error("wrong tag");
              if (!cand.components.some((c) => c.name === "@authority" && c.parameters.req === true)) throw new Error("must cover @authority;req");
              if (typeof cand.parameters.created === "number" && cand.parameters.created > now + 5) throw new Error("created in the future");
              const jwk = keys.get(String(cand.parameters.keyid));
              if (!jwk) throw new Error("unknown key");
              const key = await importPublic(jwk);
              return { algorithm: "ed25519", verify: async (d: Uint8Array, s: Uint8Array) => crypto.subtle.verify("Ed25519", key, s as BufferSource, d as BufferSource) };
            },
          },
        );
        signedKeyids.add(String(v.parameters.keyid));
      } catch (e) {
        if (!isSignatureError(e)) throw e;
      }
    }
  }
  return { url, keys, signedKeyids, maxAgeS: maxAge(res.headers.get("cache-control")), fetchedAt: now };
}
