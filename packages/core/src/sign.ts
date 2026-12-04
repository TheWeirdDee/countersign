import { component, createSignature, type FieldOccurrence, type SignatureComponent } from "http-message-sig";
import { bytesToB64 } from "./b64";
import { contentDigest } from "./digest";
import { importPrivate, type Ed25519PrivateJwk, publicJwk, jwkThumbprint } from "./jwk";

export const WEB_BOT_AUTH_TAG = "web-bot-auth";
export const DIRECTORY_TAG = "http-message-signatures-directory";
export const DIRECTORY_PATH = "/.well-known/http-message-signatures-directory";
export const DIRECTORY_MEDIA_TYPE = "application/http-message-signatures-directory+json";
/** Nonce size used by Countersign signers; matches Cloudflare's web-bot-auth reference implementation (64 bytes, base64). */
export const NONCE_BYTES = 64;

export function newNonce(): string {
  const b = new Uint8Array(NONCE_BYTES);
  crypto.getRandomValues(b);
  return bytesToB64(b);
}

async function ed25519Signer(jwk: Ed25519PrivateJwk) {
  const key = await importPrivate(jwk);
  return {
    algorithm: "ed25519",
    async sign(data: Uint8Array) {
      return new Uint8Array(await crypto.subtle.sign("Ed25519", key, data as BufferSource));
    },
  };
}

export interface SignRequestInput {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: Uint8Array;
}
export interface SignRequestOptions {
  key: Ed25519PrivateJwk;
  /** The agent's key directory URL (draft-01 §5.5: the Signature-Agent value is fetched as-is). */
  signatureAgent: string;
  label?: string;
  validitySeconds?: number;
  now?: number;
  nonce?: string;
}

/**
 * Sign an outgoing request per draft-ietf-webbotauth-httpsig-protocol-01.
 * Covers @authority, @method, @path, @query (when the URL has one), the Signature-Agent member and
 * content-digest (when there is a body). Returns the headers to add.
 */
export async function signRequest(req: SignRequestInput, opts: SignRequestOptions): Promise<Record<string, string>> {
  const label = opts.label ?? "sig1";
  const validity = opts.validitySeconds ?? 60;
  if (validity < 10 || validity > 300) throw new Error("validitySeconds must be between 10 and 300");
  const created = opts.now ?? Math.floor(Date.now() / 1000);
  const url = new URL(req.url);
  const out: Record<string, string> = {};
  out["signature-agent"] = `${label}=${JSON.stringify(opts.signatureAgent)}`;
  const components: SignatureComponent[] = ["@authority", "@method", "@path"];
  if (url.search) components.push("@query");
  components.push(component("signature-agent", { key: label }));
  if (req.body && req.body.length > 0) {
    out["content-digest"] = await contentDigest(req.body);
    components.push("content-digest");
  }
  const fields: FieldOccurrence[] = [
    ...Object.entries(req.headers ?? {}).map(([name, value]) => ({ name: name.toLowerCase(), value })),
    ...Object.entries(out).map(([name, value]) => ({ name, value })),
  ];
  const keyid = opts.key.kid ?? (await jwkThumbprint(opts.key));
  const sig = await createSignature(
    { kind: "request", method: req.method.toUpperCase(), targetUri: url.toString(), fields },
    {
      label,
      components,
      parameters: {
        created,
        expires: created + validity,
        keyid,
        alg: "ed25519",
        nonce: opts.nonce ?? newNonce(),
        tag: WEB_BOT_AUTH_TAG,
      },
      signer: await ed25519Signer(opts.key),
    },
  );
  out["signature-input"] = sig.signatureInput;
  out["signature"] = sig.signature;
  return out;
}

export interface DirectoryResponse {
  status: 200;
  headers: Record<string, string>;
  body: string;
}

/**
 * Build the key directory response (draft-01 §5.5.1 + Appendix B.1): a JWK Set of public keys, signed once per key
 * over "@authority";req and content-digest with tag "http-message-signatures-directory".
 */
export async function buildDirectoryResponse(
  keys: Ed25519PrivateJwk[],
  authority: string,
  opts: { now?: number; validitySeconds?: number } = {},
): Promise<DirectoryResponse> {
  const jwks = { keys: await Promise.all(keys.map(async (k) => publicJwk({ ...k, kid: k.kid ?? (await jwkThumbprint(k)) }))) };
  const body = JSON.stringify(jwks);
  const bodyBytes = new TextEncoder().encode(body);
  const digest = await contentDigest(bodyBytes);
  const created = opts.now ?? Math.floor(Date.now() / 1000);
  const expires = created + (opts.validitySeconds ?? 3600);
  const sigInputs: string[] = [];
  const sigs: string[] = [];
  let i = 0;
  for (const key of keys) {
    i++;
    const label = `binding${i}`;
    const fields: FieldOccurrence[] = [
      { name: "content-type", value: DIRECTORY_MEDIA_TYPE },
      { name: "content-digest", value: digest },
    ];
    const s = await createSignature(
      {
        kind: "response",
        status: 200,
        fields,
        request: { kind: "request", method: "GET", targetUri: `https://${authority}${DIRECTORY_PATH}`, fields: [] },
      },
      {
        label,
        components: [component("@authority", { req: true }), "content-digest"],
        parameters: { created, expires, keyid: key.kid ?? (await jwkThumbprint(key)), alg: "ed25519", tag: DIRECTORY_TAG },
        signer: await ed25519Signer(key),
      },
    );
    sigInputs.push(s.signatureInput);
    sigs.push(s.signature);
  }
  return {
    status: 200,
    headers: {
      "content-type": DIRECTORY_MEDIA_TYPE,
      "content-digest": digest,
      "signature-input": sigInputs.join(", "),
      signature: sigs.join(", "),
      "cache-control": "public, max-age=300, no-transform",
    },
    body,
  };
}
