import { b64urlToBytes, bytesToB64url, bytesToHex, sha256 } from "./b64";

export interface Ed25519PublicJwk {
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  kid?: string;
}
export interface Ed25519PrivateJwk extends Ed25519PublicJwk {
  d: string;
}

/** RFC 7638 thumbprint, with RFC 8037 §A.3 member set for OKP keys: {"crv","kty","x"}. */
export async function jwkThumbprint(jwk: { kty: string; crv?: string; x?: string }): Promise<string> {
  if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || typeof jwk.x !== "string") throw new Error("only Ed25519 OKP keys are supported");
  const canonical = `{"crv":"${jwk.crv}","kty":"${jwk.kty}","x":"${jwk.x}"}`;
  return bytesToB64url(await sha256(canonical));
}

export function publicJwk(jwk: Ed25519PublicJwk): Ed25519PublicJwk {
  return { kty: "OKP", crv: "Ed25519", x: jwk.x, ...(jwk.kid ? { kid: jwk.kid } : {}) };
}

export async function generateEd25519Jwk(): Promise<Ed25519PrivateJwk> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  const out: Ed25519PrivateJwk = { kty: "OKP", crv: "Ed25519", x: jwk.x!, d: jwk.d! };
  out.kid = await jwkThumbprint(out);
  return out;
}

export async function importPrivate(jwk: Ed25519PrivateJwk): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: jwk.x, d: jwk.d }, { name: "Ed25519" }, false, ["sign"]);
}
export async function importPublic(jwk: Ed25519PublicJwk): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: jwk.x }, { name: "Ed25519" }, false, ["verify"]);
}

/** Raw 32-byte public key as lowercase hex (the CIS-8 `public_key_hex`). */
export function publicKeyHex(jwk: Ed25519PublicJwk): string {
  const raw = b64urlToBytes(jwk.x);
  if (raw.length !== 32) throw new Error("Ed25519 public key must be 32 bytes");
  return bytesToHex(raw);
}

export async function ed25519Sign(jwk: Ed25519PrivateJwk, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign("Ed25519", await importPrivate(jwk), data as BufferSource));
}

/** The RFC 9421 §B.1.4 published Ed25519 test key; rejected in production mode (PRD §17.6). */
export const RFC9421_TEST_KEY_X = "JrQLj5P_89iXES9-vFgrIy29clF9CC_oPPsw3c5D0bs";
