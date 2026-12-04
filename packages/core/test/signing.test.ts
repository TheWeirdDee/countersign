import { describe, expect, it } from "vitest";
import { verify as wbaVerify } from "web-bot-auth";
import {
  buildDirectoryResponse,
  canonicalize,
  contentDigest,
  contentDigestMatches,
  fetchDirectory,
  generateEd25519Jwk,
  importPublic,
  jwkThumbprint,
  signRequest,
  type SafeFetch,
} from "../src/index";

describe("JWK thumbprint (RFC 8037 §A.3)", () => {
  it("matches the RFC 8037 published thumbprint", async () => {
    // RFC 8037 Appendix A.3
    const kid = await jwkThumbprint({ kty: "OKP", crv: "Ed25519", x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo" });
    expect(kid).toBe("kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k");
  });
});

describe("JCS (RFC 8785)", () => {
  it("sorts keys and serialises numbers per ECMAScript", () => {
    expect(canonicalize({ b: [1, "x", null], a: { z: true, y: 1e21 }, c: 0.000001 })).toBe('{"a":{"y":1e+21,"z":true},"b":[1,"x",null],"c":0.000001}');
    expect(canonicalize({ "€": 1, "\r": 2, "1": 3 })).toBe('{"\\r":2,"1":3,"€":1}');
  });
});

describe("Content-Digest", () => {
  it("round-trips and rejects a changed body", async () => {
    const body = new TextEncoder().encode('{"hello":"world"}');
    const h = await contentDigest(body);
    expect(await contentDigestMatches(h, body)).toBe(true);
    expect(await contentDigestMatches(h, new TextEncoder().encode('{"hello":"World"}'))).toBe(false);
  });
});

describe("signRequest interop with Cloudflare Research web-bot-auth", () => {
  it("produces a signature web-bot-auth verify() accepts, with dictionary Signature-Agent", async () => {
    const key = await generateEd25519Jwk();
    const url = "https://store.example.org/api/stock?sku=NW-1042";
    const h = await signRequest({ method: "GET", url }, { key, signatureAgent: "https://ada.example.org/.well-known/http-message-signatures-directory" });
    expect(h["signature-agent"]).toBe('sig1="https://ada.example.org/.well-known/http-message-signatures-directory"');
    expect(h["signature-input"]).toMatch(/^sig1=\("@authority" "@method" "@path" "@query" "signature-agent";key="sig1"\);created=\d+;expires=\d+;keyid="[^"]+";alg="ed25519";nonce="[^"]+";tag="web-bot-auth"$/);
    const pub = await importPublic(key);
    const request = new Request(url, { headers: h });
    const verified = await wbaVerify(request, {
      resolver: async (cand) => ({ algorithm: "ed25519", keyid: cand.keyid, verify: (d: Uint8Array, s: Uint8Array) => crypto.subtle.verify("Ed25519", pub, s as BufferSource, d as BufferSource) }),
    });
    expect(verified.keyid).toBe(key.kid);
    expect(verified.signatureAgent?.uri).toBe("https://ada.example.org/.well-known/http-message-signatures-directory");
    expect(verified.nonce).toBeDefined();
  });

  it("covers content-digest when there is a body", async () => {
    const key = await generateEd25519Jwk();
    const body = new TextEncoder().encode('{"sku":"NW-1042","qty":2}');
    const h = await signRequest({ method: "POST", url: "https://store.example.org/api/checkout", body }, { key, signatureAgent: "https://a.example/x" });
    expect(h["content-digest"]).toMatch(/^sha-256=:/);
    expect(h["signature-input"]).toContain('"content-digest"');
  });
});

function fetcherFor(resp: { status: number; headers: Record<string, string>; body: string }): SafeFetch {
  return async () => ({ status: resp.status, headers: new Headers(resp.headers), body: new TextEncoder().encode(resp.body) });
}

describe("key directory (draft-01 §5.5, Appendix B.1)", () => {
  it("validates a signed directory", async () => {
    const key = await generateEd25519Jwk();
    const resp = await buildDirectoryResponse([key], "ada.example.org");
    const dir = await fetchDirectory("https://ada.example.org/.well-known/http-message-signatures-directory", fetcherFor(resp));
    expect(dir.keys.has(key.kid!)).toBe(true);
    expect(dir.signedKeyids.has(key.kid!)).toBe(true);
    expect(JSON.parse(resp.body).keys[0]).not.toHaveProperty("d");
  });

  it("A11: one changed body byte loses the directory signature", async () => {
    const key = await generateEd25519Jwk();
    const resp = await buildDirectoryResponse([key], "ada.example.org");
    const tampered = { ...resp, body: resp.body.replace('"kty":"OKP"', '"kty":"OKP" ') };
    const dir = await fetchDirectory("https://ada.example.org/.well-known/http-message-signatures-directory", fetcherFor(tampered));
    expect(dir.signedKeyids.size).toBe(0);
  });

  it("a signature bound to another authority does not verify", async () => {
    const key = await generateEd25519Jwk();
    const resp = await buildDirectoryResponse([key], "ada.example.org");
    const dir = await fetchDirectory("https://evil.example.org/.well-known/http-message-signatures-directory", fetcherFor(resp));
    expect(dir.signedKeyids.size).toBe(0);
  });

  it("rejects wrong media type, redirects and private keys", async () => {
    const key = await generateEd25519Jwk();
    const resp = await buildDirectoryResponse([key], "a.example");
    const u = "https://a.example/.well-known/http-message-signatures-directory";
    await expect(fetchDirectory(u, fetcherFor({ ...resp, headers: { ...resp.headers, "content-type": "application/json" } }))).rejects.toMatchObject({ reason: "directory_invalid" });
    await expect(fetchDirectory(u, fetcherFor({ ...resp, status: 302 } as never))).rejects.toMatchObject({ reason: "directory_unreachable" });
    await expect(fetchDirectory(u, fetcherFor({ ...resp, body: JSON.stringify({ keys: [key] }) }))).rejects.toMatchObject({ reason: "directory_invalid" });
  });
});
