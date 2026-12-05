import { RegistryUnavailableError, type AgentRecord, type BadgeResult, type ExternalKey, type KeyBinding, type NetworkConfig, type RegistryReader } from "./types";

export const DEFAULT_MCP_URL = "https://agent-registry-mcp.concordium.com/mcp";

/** Minimal MCP (streamable HTTP, JSON-RPC 2.0) client for the hosted Concordium Agent Registry server. */
export class McpClient {
  private sessionId: string | undefined;
  private initializing: Promise<void> | undefined;
  private nextId = 1;
  constructor(private readonly url = DEFAULT_MCP_URL, private readonly timeoutMs = 8000) {}

  private async post(body: unknown): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    let res: Response;
    try {
      res = await fetch(this.url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      throw new RegistryUnavailableError(`MCP unreachable: ${(e as Error).message}`);
    }
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    const text = await res.text();
    if (res.status >= 500) throw new RegistryUnavailableError(`MCP HTTP ${res.status}`);
    if (!text) return { status: res.status, json: null };
    const payload = text.includes("data:") && !text.trimStart().startsWith("{")
      ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("")
      : text;
    try {
      return { status: res.status, json: JSON.parse(payload) };
    } catch {
      throw new RegistryUnavailableError(`MCP returned non-JSON (HTTP ${res.status})`);
    }
  }

  private async init(): Promise<void> {
    if (this.sessionId) return;
    this.initializing ??= (async () => {
      await this.post({
        jsonrpc: "2.0",
        id: this.nextId++,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "countersign", version: "0.1.0" } },
      });
      await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    })().finally(() => {
      this.initializing = undefined;
    });
    await this.initializing;
  }

  /** Call a tool and return its parsed JSON text result. Tool errors are returned as { error }. */
  async call(name: string, args: Record<string, unknown>): Promise<{ result?: unknown; error?: string }> {
    await this.init();
    let r = await this.post({ jsonrpc: "2.0", id: this.nextId++, method: "tools/call", params: { name, arguments: args } });
    if (r.status === 404 || r.status === 400) {
      this.sessionId = undefined; // session expired: re-initialise once
      await this.init();
      r = await this.post({ jsonrpc: "2.0", id: this.nextId++, method: "tools/call", params: { name, arguments: args } });
    }
    if (r.json?.error) throw new RegistryUnavailableError(`MCP error: ${r.json.error.message}`);
    const res = r.json?.result;
    const text: string | undefined = res?.content?.find((c: { type: string }) => c.type === "text")?.text;
    if (res?.isError) return { error: text ?? "tool error" };
    if (text === undefined) return { result: res?.structuredContent ?? null };
    try {
      return { result: JSON.parse(text) };
    } catch {
      return { result: text };
    }
  }

  async listTools(): Promise<unknown> {
    await this.init();
    const r = await this.post({ jsonrpc: "2.0", id: this.nextId++, method: "tools/list", params: {} });
    return r.json?.result;
  }
}

/** Errors the server reports for transport/chain problems rather than "not found". */
function isTransient(msg: string): boolean {
  return /timeout|timed out|unavailable|connect|ECONN|grpc|deadline|503|502|rate/i.test(msg) && !/not found|no agent|invalid/i.test(msg);
}

export function toAgentRecord(r: any): AgentRecord | null {
  if (!r || typeof r !== "object") return null;
  const rec = r.agent ?? r.record ?? r;
  if (rec.token_id === undefined && rec.token_id_u64 === undefined) return null;
  return {
    tokenId: String(rec.token_id ?? rec.token_id_u64),
    tokenAddress: String(rec.token_address ?? ""),
    owner: String(rec.owner_account ?? rec.owner ?? ""),
    agentUri: rec.agent_uri ?? null,
    metadataHashHex: rec.metadata_hash_hex ?? null,
    agentWallet: rec.agent_wallet ?? null,
    status: String(rec.status ?? ""),
  };
}

export class McpRegistryReader implements RegistryReader {
  readonly source = "mcp" as const;
  constructor(private readonly cfg: NetworkConfig, private readonly client = new McpClient()) {}

  private async tool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const { result, error } = await this.client.call(name, { ...args, network: this.cfg.network });
    if (error !== undefined) {
      if (isTransient(error)) throw new RegistryUnavailableError(error);
      return { __error: error };
    }
    return result;
  }

  async ownerOfKey(key: ExternalKey): Promise<KeyBinding | null> {
    const r: any = await this.tool("owner_of_key", { external_key: key });
    if (!r || r.__error) return null;
    // Live shape (2026-12-05): { owner, external_key, proof_scheme, metadata, status: "Active", last_updated }
    const reg = r.registration ?? r;
    if (reg.status !== undefined && reg.status !== "Active") return null;
    const account = reg.owner ?? reg.account ?? reg.concordium_account;
    return typeof account === "string" ? { account, raw: r } : null;
  }

  async agentByExternalReference(key: ExternalKey): Promise<AgentRecord | null> {
    const r: any = await this.tool("agent_by_external_reference", {
      external_reference: { contract_address: this.cfg.cis8, kind: "Cis8", key },
    });
    if (!r || r.__error) return null;
    return toAgentRecord(r);
  }

  async agentOf(tokenId: string): Promise<AgentRecord | null> {
    const r: any = await this.tool("agent_of", { token_id: tokenId });
    if (!r || r.__error) return null;
    return toAgentRecord(r);
  }

  async checkBadge(tokenAddress: string): Promise<BadgeResult> {
    const r: any = await this.tool("check_badge", { id: tokenAddress });
    if (!r || r.__error) return { ok: false, detail: r?.__error ?? "no result", raw: r };
    // Live shape (2026-12-04): { badge_valid: boolean, checks: {...}, issues: [{severity, field, message}] }
    const ok = r.badge_valid === true;
    const firstError = Array.isArray(r.issues) ? r.issues.find((i: { severity?: string }) => i.severity === "error") : undefined;
    return { ok, detail: ok ? "badge_valid: true" : String(firstError?.message ?? "badge_valid: false"), raw: r };
  }
}
