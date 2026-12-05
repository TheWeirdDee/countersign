/**
 * Three requests against the protected endpoint:
 *   1. unsigned                                   → 403 unsigned
 *   2. claims Ada's public key, signs with another → 403 bad_signature (a copied identity)
 *   3. signed by your own registered agent         → 200 with your owner account
 * For 3, set AGENT_JWK_FILE (the private JWK from `pnpm countersign init`) and SIGNATURE_AGENT (your directory URL).
 */
import { readFileSync } from "node:fs";
import { generateEd25519Jwk, jwkThumbprint, signRequest, type Ed25519PrivateJwk, type Ed25519PublicJwk } from "@countersign/core";

const BASE = process.env.TARGET_URL ?? `http://localhost:${process.env.PORT ?? 8787}`;
const URL_ = `${BASE}/api/hello`;
const ADA_DIR = "https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory";

async function show(label: string, res: Response) {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const what = res.ok ? `owner ${body.owner}` : `${body.reason}: ${body.title}`;
  console.log(`${label.padEnd(44)} → ${res.status}  ${what}`);
}

await show("1. Unsigned request", await fetch(URL_));

const ada = (await (await fetch(ADA_DIR)).json()) as { keys: Ed25519PublicJwk[] };
const someoneElse = await generateEd25519Jwk();
const forged = await signRequest({ method: "GET", url: URL_ }, { key: { ...someoneElse, kid: await jwkThumbprint(ada.keys[0]!) }, signatureAgent: ADA_DIR, validitySeconds: 60 });
await show("2. Copied identity (Ada's key, wrong signer)", await fetch(URL_, { headers: forged }));

const file = process.env.AGENT_JWK_FILE;
const dir = process.env.SIGNATURE_AGENT;
if (file && dir) {
  const key = JSON.parse(readFileSync(file, "utf8")) as Ed25519PrivateJwk;
  const sig = await signRequest({ method: "GET", url: URL_ }, { key, signatureAgent: dir, validitySeconds: 60 });
  await show("3. Your registered agent", await fetch(URL_, { headers: sig }));
} else {
  console.log("3. Your registered agent: skipped. Set AGENT_JWK_FILE and SIGNATURE_AGENT (see docs/quickstart-agent.md).");
}
