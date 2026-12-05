/** Node-only helpers: key files (mode 0600) and wallet exports. */
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { generateEd25519Jwk, type Ed25519PrivateJwk } from "@countersign/core";
import { buildBasicAccountSigner } from "@concordium/web-sdk";
import { loadWalletExport, type LoadedWallet } from "./concordium";

export async function loadAgentKey(path: string): Promise<Ed25519PrivateJwk> {
  const jwk = JSON.parse(await readFile(path, "utf8")) as Ed25519PrivateJwk;
  if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || !jwk.d) throw new Error(`${path} is not an Ed25519 private JWK`);
  return jwk;
}
export async function loadOrCreateAgentKey(path: string): Promise<{ key: Ed25519PrivateJwk; created: boolean }> {
  try {
    return { key: await loadAgentKey(path), created: false };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const key = await generateEd25519Jwk();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(key, null, 2), { mode: 0o600 });
  await chmod(path, 0o600).catch(() => {});
  return { key, created: true };
}
/**
 * Load a wallet from a Browser Wallet `.export` file, or from a simple key file
 * `{ "address": "<base58>", "signKeyHex": "<64 hex>" }` (single-key accounts).
 */
export async function loadWalletFile(path: string): Promise<LoadedWallet> {
  const text = await readFile(path, "utf8");
  const j = JSON.parse(text) as { address?: string; signKeyHex?: string };
  if (j.address && j.signKeyHex) {
    if (!/^[0-9a-fA-F]{64}$/.test(j.signKeyHex)) throw new Error(`${path}: signKeyHex must be 64 hex characters`);
    return { address: j.address, signer: buildBasicAccountSigner(j.signKeyHex), signKeyHex: j.signKeyHex };
  }
  return loadWalletExport(text);
}
