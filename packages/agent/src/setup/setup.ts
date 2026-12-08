/**
 * Headless agent setup (PRD §9.2 step 4): the same on-chain steps as the Console wizard, run by script.
 * Every step reads chain state first and is skipped when already done, so a re-run never submits twice.
 */
import { McpClient, publicKeyHex, sha256Hex, networkFromEnv, type Ed25519PrivateJwk, type NetworkConfig } from "@countersign/core";
import { grpcClient, rawAccountSign, submitContractUpdate, type LoadedWallet, type TxOutcome } from "../concordium";

export interface SetupInput {
  name: string;
  description: string;
  key: Ed25519PrivateJwk;
  owner: LoadedWallet;
  /** The wallet the agent pays from; must sign the setAgentWallet proof. Defaults to the owner. */
  agentWallet?: LoadedWallet;
  signatureAgent: string;
  cardUrl: string;
  skills?: Array<{ id: string; name: string; description: string; tags?: string[] }>;
  network?: NetworkConfig;
  /** Persist the exact card bytes and wait until cardUrl serves them. */
  publishCard: (bytes: string) => Promise<void>;
  log?: (step: string, msg: string) => void;
}

export interface SetupResult {
  owner: string;
  tokenId: string;
  tokenAddress: string;
  cardSha256: string;
  agentWallet: string;
  badgeValid: boolean;
  txs: Record<string, string>;
}

export class SetupError extends Error {
  constructor(public readonly step: string, message: string) {
    super(`${step} didn't complete: ${message}`);
  }
}

async function tool(mcp: McpClient, step: string, name: string, args: Record<string, unknown>): Promise<any> {
  const { result, error } = await mcp.call(name, args);
  if (error !== undefined) throw new SetupError(step, `${name}: ${error}`);
  return result;
}

function ensure(step: string, o: TxOutcome): string {
  if (!o.success) throw new SetupError(step, `transaction ${o.hash} rejected: ${o.detail}`);
  return o.hash;
}

export async function setupAgent(input: SetupInput, mcp = new McpClient()): Promise<SetupResult> {
  const net = input.network ?? networkFromEnv();
  const log = input.log ?? (() => {});
  const client = grpcClient();
  const txs: Record<string, string> = {};
  const owner = input.owner.address;
  const extKey = { namespace: net.keyNamespace, key_type: "ed25519", public_key_hex: publicKeyHex(input.key) };
  const n = { network: net.network };

  // 1. Bind the agent key to the owner account (CIS-8, proof scheme solana-ed25519: raw ed25519 over canonical bytes)
  const bound = await tool(mcp, "Bind key", "owner_of_key", { ...n, external_key: extKey });
  // Live shape (2026-12-05): { owner, external_key, proof_scheme, metadata, status, last_updated }
  const boundAccount = bound?.owner ?? bound?.account ?? bound?.registration?.account ?? bound?.concordium_account;
  if (bound && boundAccount && boundAccount !== owner) throw new SetupError("Bind key", `key already bound to ${boundAccount}`);
  if (!bound) {
    const canon = await tool(mcp, "Bind key", "build_cis8_canonical_bytes", {
      ...n,
      concordium_account: owner,
      external_namespace: net.keyNamespace,
      external_key_namespace: net.keyNamespace,
      external_key_type: "ed25519",
      external_public_key_hex: extKey.public_key_hex,
      proof_scheme: "solana-ed25519",
    });
    const msg = Buffer.from(canon.bytes_hex, "hex");
    const keyObj = await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: input.key.x, d: input.key.d }, { name: "Ed25519" }, false, ["sign"]);
    const sig = Buffer.from(await crypto.subtle.sign("Ed25519", keyObj, msg)).toString("hex");
    const built = await tool(mcp, "Bind key", "build_cis8_register", {
      ...n,
      sender: owner,
      external_key: extKey,
      proof: { scheme: "solana-ed25519", signature_hex: sig },
      metadata: [{ key: "purpose", value: "web-bot-auth" }],
    });
    txs.bind = ensure("Bind key", await submitContractUpdate(client, input.owner, built));
    log("bind", `CIS-8 registerExternalKey ${txs.bind}`);
  } else log("bind", `already bound to ${boundAccount}`);

  // 2. Register the CIS-8004 agent referencing the binding
  const ref = { contract_address: net.cis8, kind: "Cis8", key: extKey };
  let agent = await tool(mcp, "Register agent", "agent_by_external_reference", { ...n, external_reference: ref });
  if (!agent) {
    const built = await tool(mcp, "Register agent", "build_register", { ...n, sender: owner, external_reference: ref });
    txs.register = ensure("Register agent", await submitContractUpdate(client, input.owner, built));
    log("register", `CIS-8004 register ${txs.register}`);
    agent = await tool(mcp, "Register agent", "agent_by_external_reference", { ...n, external_reference: ref });
    if (!agent) throw new SetupError("Register agent", "agent not found by external reference after registration");
  } else log("register", `already registered as token ${agent.token_id}`);
  const tokenId = String(agent.token_id ?? agent.token_id_u64);
  const tokenAddress: string = agent.token_address ?? (await tool(mcp, "Register agent", "token_address", { contract_index: net.cis8004.index, contract_subindex: net.cis8004.subindex, token_id: tokenId })).token_address;
  if ((agent.owner_account ?? agent.owner) !== owner) throw new SetupError("Register agent", `agent owned by ${agent.owner_account}`);

  // 3. Agent Card with the web-bot-auth service and the Concordium badge
  const walletAddr = input.agentWallet?.address ?? owner;
  const base = await tool(mcp, "Create Agent Card", "build_agent_card", {
    ...n,
    name: input.name,
    description: input.description,
    agent_uri: input.cardUrl,
    owner_account: owner,
    agent_wallet: walletAddr,
    token_id: tokenId,
    skills: input.skills ?? [],
    services: { "web-bot-auth": input.signatureAgent },
  });
  // Live shape (2026-12-04): { agent_card_json: string (badge extension included), metadata_hash_hex, token_address }
  const card = JSON.parse(base.agent_card_json);
  const services = Array.isArray(card.services) ? card.services.filter((s: { name?: string }) => s?.name !== "web-bot-auth") : [];
  services.push({ name: "web-bot-auth", endpoint: input.signatureAgent, version: "draft-ietf-webbotauth-httpsig-protocol-01" });
  card.services = services;
  const cardBytes = JSON.stringify(card, null, 2);
  const cardSha256 = await sha256Hex(cardBytes);
  await input.publishCard(cardBytes);
  log("card", `card published at ${input.cardUrl} sha256 ${cardSha256}`);

  // 4. Pin agent_uri + metadata_hash on-chain
  const current = await tool(mcp, "Register agent", "agent_of", { ...n, token_id: tokenId });
  if (current.agent_uri !== input.cardUrl || String(current.metadata_hash_hex).toLowerCase() !== cardSha256) {
    const built = await tool(mcp, "Register agent", "build_set_agent_uri", { ...n, sender: owner, token_id: tokenId, agent_uri: input.cardUrl, metadata_hash_hex: cardSha256 });
    txs.setUri = ensure("Register agent", await submitContractUpdate(client, input.owner, built));
    log("uri", `setAgentUri ${txs.setUri}`);
  } else log("uri", "agent_uri and hash already pinned");

  // 5. Payment wallet (agentWallet): the wallet signs the 162-byte canonical message; the owner submits
  const wallet = input.agentWallet ?? input.owner;
  const curWallet = await tool(mcp, "Set payment wallet", "get_agent_wallet", { ...n, token_id: tokenId });
  const curAddr = curWallet?.agent_wallet ?? curWallet?.wallet ?? curWallet;
  if (curAddr !== wallet.address) {
    const deadline = Date.now() + 10 * 60_000;
    const canon = await tool(mcp, "Set payment wallet", "set_agent_wallet_canonical_bytes", { ...n, token_id: tokenId, new_wallet: wallet.address, deadline_unix_ms: deadline });
    const sig = Buffer.from(await rawAccountSign(wallet, Buffer.from(canon.bytes_hex, "hex"))).toString("hex");
    const built = await tool(mcp, "Set payment wallet", "build_set_agent_wallet", { ...n, token_id: tokenId, new_wallet: wallet.address, deadline_unix_ms: deadline, signature_hex: sig, sender: owner });
    txs.setWallet = ensure("Set payment wallet", await submitContractUpdate(client, input.owner, built));
    log("wallet", `setAgentWallet ${txs.setWallet}`);
  } else log("wallet", `agentWallet already ${wallet.address}`);

  // 6. Badge
  const badge = await tool(mcp, "Run live check", "check_badge", { ...n, id: tokenAddress });
  log("badge", `badge_valid=${badge.badge_valid}${badge.badge_valid ? "" : ` issues=${JSON.stringify(badge.issues)}`}`);
  return { owner, tokenId, tokenAddress, cardSha256, agentWallet: wallet.address, badgeValid: badge.badge_valid === true, txs };
}
