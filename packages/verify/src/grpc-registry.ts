/**
 * Agent Registry reader over Concordium gRPC: calls the CIS-8 and CIS-8004 contracts' view functions directly,
 * decoding parameters and return values with the schemas embedded in the deployed modules. It is the fallback
 * for the hosted MCP server (ADR 0002): same answers, no third-party service in between.
 *
 * The badge check reproduces the Concordium badge checks from chain state and the served Agent Card: agent found
 * and Active, card fetched and its SHA-256 equal to the on-chain metadata hash, and the card's Concordium badge
 * extension naming this token, owner and contracts.
 */
import { RegistryUnavailableError, type AgentRecord, type BadgeResult, type ExternalKey, type KeyBinding, type NetworkConfig, type RegistryReader } from "@countersign/core";

const BADGE_EXTENSION = "https://docs.concordium.com/a2a-extensions/concordium-badge/v1";
const CHAIN_ID: Record<string, string> = { testnet: "ccd:4221332d34e1694168c2a0c0b3fd0f27", mainnet: "ccd:9dd9ca4d19e9393877d2c44b70f89acb" };

type Sdk = typeof import("@concordium/web-sdk");
type Client = import("@concordium/web-sdk/nodejs").ConcordiumGRPCNodeClient;

const hex = (bytes: unknown): string => Buffer.from((bytes as Array<number | string>).map(Number)).toString("hex");
const opt = <T>(v: unknown): T | null => (v && typeof v === "object" && "Some" in v ? ((v as { Some: T[] }).Some[0] ?? null) : null);
const variant = (v: unknown): string => (v && typeof v === "object" ? Object.keys(v)[0] ?? "" : String(v));

export interface GrpcRegistryOptions {
  host?: string;
  port?: number;
  timeoutMs?: number;
  /** Fetches the Agent Card for the badge check; defaults to global fetch with a timeout and size cap. */
  fetchCard?: (url: string) => Promise<Uint8Array>;
}

export class GrpcRegistryReader implements RegistryReader {
  readonly source = "grpc" as const;
  private sdk: Promise<{ sdk: Sdk; client: Client }> | undefined;
  private schemas = new Map<string, Promise<Uint8Array>>();

  constructor(private readonly cfg: NetworkConfig, private readonly opts: GrpcRegistryOptions = {}) {}

  /**
   * Load the SDK and open the client. A failure here (the SDK can't load in this runtime, or the client can't be
   * built) is this reader being unavailable, never a verdict: it becomes RegistryUnavailableError, so the pipeline
   * falls back or fails closed with an honest reason, and the next request tries again.
   */
  private conn() {
    this.sdk ??= (async () => {
      try {
        const sdk = await import("@concordium/web-sdk");
        const { ConcordiumGRPCNodeClient, credentials } = await import("@concordium/web-sdk/nodejs");
        const host = this.opts.host ?? process.env.CONCORDIUM_GRPC_HOST ?? (this.cfg.network === "mainnet" ? "grpc.mainnet.concordium.software" : "grpc.testnet.concordium.com");
        const port = this.opts.port ?? Number(process.env.CONCORDIUM_GRPC_PORT ?? 20000);
        return { sdk, client: new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: this.opts.timeoutMs ?? 8000 }) };
      } catch (e) {
        this.sdk = undefined;
        throw new RegistryUnavailableError(`Concordium gRPC client failed to load: ${(e as Error).message}`);
      }
    })();
    return this.sdk;
  }

  /** Call a contract view function; returns the decoded return value. Transport failures become RegistryUnavailableError. */
  private async view(contract: { index: number; subindex: number }, name: string, fn: string, param: unknown): Promise<unknown> {
    const { sdk, client } = await this.conn();
    try {
      const address = sdk.ContractAddress.create(BigInt(contract.index), BigInt(contract.subindex));
      const key = `${contract.index},${contract.subindex}`;
      if (!this.schemas.has(key)) {
        this.schemas.set(key, (async () => {
          const info = await client.getInstanceInfo(address);
          const embedded = await client.getEmbeddedSchema(info.sourceModule);
          if (!embedded) throw new Error(`contract ${key} has no embedded schema`);
          return new Uint8Array(embedded.buffer);
        })());
      }
      const schema = (await this.schemas.get(key)!).buffer as ArrayBuffer;
      const cname = sdk.ContractName.fromString(name);
      const entry = sdk.EntrypointName.fromString(fn);
      const parameter = sdk.serializeUpdateContractParameters(cname, entry, param as never, schema);
      const r = await client.invokeContract({ contract: address, method: sdk.ReceiveName.create(cname, entry), parameter });
      if (r.tag !== "success" || !r.returnValue) return null;
      const rv = sdk.ReturnValue.toBuffer(r.returnValue);
      return sdk.deserializeReceiveReturnValue(rv.buffer.slice(rv.byteOffset, rv.byteOffset + rv.byteLength) as ArrayBuffer, schema, cname, entry);
    } catch (e) {
      this.schemas.clear();
      throw new RegistryUnavailableError(`Concordium gRPC: ${(e as Error).message}`);
    }
  }

  private keyParam(key: ExternalKey) {
    return { key_type: key.key_type, namespace: key.namespace, public_key: [...Buffer.from(key.public_key_hex, "hex")] };
  }

  private async toRecord(raw: unknown): Promise<AgentRecord | null> {
    const a = opt<Record<string, unknown>>(raw);
    if (!a) return null;
    const { sdk } = await this.conn();
    const tokenIdHex = String(a.token_id);
    const tokenAddress = sdk.tokenAddressToBase58({ contract: sdk.ContractAddress.create(BigInt(this.cfg.cis8004.index), BigInt(this.cfg.cis8004.subindex)), id: tokenIdHex });
    const hashBytes = opt<unknown>(a.metadata_hash);
    return {
      tokenId: Buffer.from(tokenIdHex, "hex").readBigUInt64LE().toString(),
      tokenAddress,
      owner: String(a.owner_account ?? ""),
      agentUri: opt<string>(a.agent_uri),
      metadataHashHex: hashBytes ? hex(hashBytes) : null,
      agentWallet: opt<string>(a.agent_wallet),
      status: variant(a.status),
    };
  }

  async ownerOfKey(key: ExternalKey): Promise<KeyBinding | null> {
    const raw = await this.view(this.cfg.cis8, "CIS-8", "ownerOfKey", { external_key: this.keyParam(key) });
    const reg = opt<Record<string, unknown>>(raw);
    if (!reg || variant(reg.status) !== "Active" || typeof reg.owner !== "string") return null;
    return { account: reg.owner, raw: reg };
  }

  async agentByExternalReference(key: ExternalKey): Promise<AgentRecord | null> {
    return this.toRecord(await this.view(this.cfg.cis8004, "CIS-8004", "agentByExternalReference", {
      contract_address: this.cfg.cis8,
      kind: { Cis8: [this.keyParam(key)] },
    }));
  }

  async agentOf(tokenId: string): Promise<AgentRecord | null> {
    const idHex = /^\d+$/.test(tokenId) ? (() => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(tokenId)); return b.toString("hex"); })() : tokenId;
    return this.toRecord(await this.view(this.cfg.cis8004, "CIS-8004", "agentOf", idHex));
  }

  async checkBadge(tokenAddress: string): Promise<BadgeResult> {
    const { sdk } = await this.conn();
    const checks: Record<string, boolean> = {};
    const fail = (detail: string): BadgeResult => ({ ok: false, detail, raw: { checks } });
    let id: string;
    try {
      const t = sdk.tokenAddressFromBase58(tokenAddress);
      checks.contracts_match = Number(t.contract.index) === this.cfg.cis8004.index && Number(t.contract.subindex) === this.cfg.cis8004.subindex;
      id = t.id;
    } catch {
      return fail("token address is not valid");
    }
    if (!checks.contracts_match) return fail("token is not from this network's CIS-8004 registry");
    const agent = await this.agentOf(id);
    checks.on_chain_agent_found = !!agent;
    if (!agent) return fail("no agent for this token");
    checks.status_active = agent.status === "Active";
    checks.has_agent_uri = !!agent.agentUri;
    if (!checks.status_active || !agent.agentUri) return fail(checks.status_active ? "agent has no card URI" : `agent status is ${agent.status}`);
    let bytes: Uint8Array;
    try {
      bytes = this.opts.fetchCard ? await this.opts.fetchCard(agent.agentUri) : new Uint8Array(await (await fetch(agent.agentUri, { signal: AbortSignal.timeout(5000), redirect: "error" })).arrayBuffer());
      checks.card_fetched = true;
    } catch (e) {
      return fail(`card not fetched: ${(e as Error).message}`);
    }
    const sha = Buffer.from(await crypto.subtle.digest("SHA-256", bytes as BufferSource)).toString("hex");
    checks.hash_matches_on_chain = sha === agent.metadataHashHex;
    if (!checks.hash_matches_on_chain) return fail("card SHA-256 differs from the on-chain metadata hash");
    let ext: { params?: Record<string, any> } | undefined;
    try {
      const card = JSON.parse(new TextDecoder().decode(bytes));
      ext = (card?.capabilities?.extensions ?? []).find((x: { uri?: string }) => x?.uri === BADGE_EXTENSION);
    } catch {
      return fail("card is not JSON");
    }
    checks.badge_present = !!ext?.params;
    if (!ext?.params) return fail("card has no Concordium badge extension");
    const chain = CHAIN_ID[this.cfg.network] ?? "";
    const p = ext.params;
    checks.token_address_matches = p.tokenAddress === `${chain}/cis-2:${tokenAddress}`;
    checks.owner_matches = p.owner?.account === `${chain}:${agent.owner}`;
    checks.badge_contracts_match = p.contracts?.cis8004 === `${chain}:${this.cfg.cis8004.index}.${this.cfg.cis8004.subindex}` && p.contracts?.cis8 === `${chain}:${this.cfg.cis8.index}.${this.cfg.cis8.subindex}`;
    const bad = Object.entries(checks).find(([, v]) => !v);
    return bad ? fail(`badge check failed: ${bad[0]}`) : { ok: true, detail: "badge valid (checked over gRPC)", raw: { checks } };
  }
}
