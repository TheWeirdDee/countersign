/**
 * The impostor: copies Ada's public key directory URL, key id and badge, but signs with its own key.
 * Countersign refuses it (bad_signature). A badge-only check would let it in.
 */
import { jwkThumbprint, signRequest, type Ed25519PublicJwk } from "@countersign/core";
import { directory, key, show, STORE } from "@countersign/example-agents-shared";

const ada = (await (await fetch(directory("ada"))).json()) as { keys: Ed25519PublicJwk[] };
const adaKeyId = await jwkThumbprint(ada.keys[0]!);
const badge = process.env.ADA_TOKEN_ADDRESS;
const extra: Record<string, string> = badge ? { "x-agent-badge": badge } : {};
const url = `${STORE}/api/catalog`;
const sig = await signRequest({ method: "GET", url, headers: extra }, { key: { ...key("evil"), kid: adaKeyId }, signatureAgent: directory("ada"), validitySeconds: 60 });
await show("GET /api/catalog as 'Ada'", await fetch(url, { headers: { ...extra, ...sig } }));
