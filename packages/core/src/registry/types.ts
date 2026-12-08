export interface ExternalKey {
  namespace: string;
  key_type: "ed25519";
  public_key_hex: string;
}
export interface ContractAddress {
  index: number;
  subindex: number;
}
export interface AgentRecord {
  tokenId: string;
  tokenAddress: string;
  owner: string;
  agentUri: string | null;
  metadataHashHex: string | null;
  agentWallet: string | null;
  status: "Active" | "Revoked" | string;
}
export interface KeyBinding {
  account: string;
  raw: unknown;
}
export interface BadgeResult {
  ok: boolean;
  detail: string;
  raw: unknown;
}

/** Thrown when Concordium can't be reached; distinct from "not found" (which returns null). */
export class RegistryUnavailableError extends Error {}

export interface RegistryReader {
  readonly source: "mcp" | "grpc";
  ownerOfKey(key: ExternalKey): Promise<KeyBinding | null>;
  agentByExternalReference(key: ExternalKey): Promise<AgentRecord | null>;
  agentOf(tokenId: string): Promise<AgentRecord | null>;
  checkBadge(tokenAddress: string): Promise<BadgeResult>;
}

export interface NetworkConfig {
  network: "testnet" | "mainnet" | "devnet";
  cis8: ContractAddress;
  cis8004: ContractAddress;
  /** CIS-8 namespace used for Countersign Web Bot Auth keys. */
  keyNamespace: string;
}

/** Values confirmed live with MCP `contract_info` on 2026-12-04 (V1). */
export const TESTNET: NetworkConfig = {
  network: "testnet",
  cis8: { index: 12801, subindex: 0 },
  cis8004: { index: 12802, subindex: 0 },
  keyNamespace: "solana:testnet",
};

/** x402 (CAIP-2) id of Concordium testnet, used by the payment middleware, agents and facilitator. */
export const X402_TESTNET = "ccd:4221332d34e1694168c2a0c0b3fd0f27";

/**
 * What the browser needs to know about the configured network: its name for messages, the genesis-hash prefix the
 * Browser Wallet must be on, and the explorer to link to. Built on the server from networkFromEnv() and passed to the
 * wallet UI explicitly, so the browser never assumes testnet.
 */
export interface PublicNetwork {
  name: "testnet" | "mainnet" | "devnet";
  label: string;
  genesisPrefix: string;
  explorer: string | null;
}

export function publicNetwork(env: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env): PublicNetwork {
  const n = networkFromEnv(env);
  const explorers: Record<string, string> = { testnet: "https://ccdexplorer.io/testnet", mainnet: "https://ccdexplorer.io/mainnet" };
  return {
    name: n.network,
    label: n.network[0]!.toUpperCase() + n.network.slice(1),
    genesisPrefix: n.x402.replace(/^ccd:/, "").toLowerCase(),
    explorer: env.CONCORDIUM_EXPLORER_URL ?? explorers[n.network] ?? null,
  };
}

/**
 * The network every component reads Concordium from. CONCORDIUM_NETWORK=testnet (the default) uses the values above.
 * Any other network must be given in full: CONCORDIUM_CIS8_INDEX, CONCORDIUM_CIS8004_INDEX, CONCORDIUM_KEY_NAMESPACE
 * and X402_NETWORK. There are no built-in mainnet values on purpose: a missing one is an error, never a fallback to
 * testnet contracts. The switch is one place, checked at start-up (see docs/path-to-mainnet.md).
 */
export function networkFromEnv(env: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env): NetworkConfig & { x402: string } {
  const name = env.CONCORDIUM_NETWORK ?? "testnet";
  if (name === "testnet") return { ...TESTNET, x402: env.X402_NETWORK ?? X402_TESTNET };
  if (name !== "mainnet" && name !== "devnet") throw new Error(`CONCORDIUM_NETWORK must be testnet, mainnet or devnet (got "${name}")`);
  const need = ["CONCORDIUM_CIS8_INDEX", "CONCORDIUM_CIS8004_INDEX", "CONCORDIUM_KEY_NAMESPACE", "X402_NETWORK"] as const;
  const missing = need.filter((k) => !env[k]);
  if (missing.length) throw new Error(`CONCORDIUM_NETWORK=${name} needs ${missing.join(", ")}; there are no built-in values for it`);
  const idx = (k: string) => {
    const v = Number(env[k]);
    if (!Number.isInteger(v) || v < 0) throw new Error(`${k} must be a contract index`);
    return { index: v, subindex: 0 };
  };
  return { network: name, cis8: idx("CONCORDIUM_CIS8_INDEX"), cis8004: idx("CONCORDIUM_CIS8004_INDEX"), keyNamespace: env.CONCORDIUM_KEY_NAMESPACE!, x402: env.X402_NETWORK! };
}
