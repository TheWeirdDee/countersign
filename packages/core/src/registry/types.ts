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
