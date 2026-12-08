// Isolated pipeline tests. The registry reader and HTTP fetcher below are test fixtures: they exist only here so each
// reason code can be produced deterministically. Live testnet behaviour is covered by scripts/spike and test:testnet.
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildDirectoryResponse,
  generateEd25519Jwk,
  MemoryKV,
  publicKeyHex,
  RegistryUnavailableError,
  sha256Hex,
  signRequest,
  verifyRequest,
  DEFAULT_CONFIG,
  type AgentRecord,
  type Ed25519PrivateJwk,
  type RegistryReader,
  type SafeFetch,
  type VerifyDeps,
  TESTNET,
} from "../src/index";

const SA = "https://ada.example.org/.well-known/http-message-signatures-directory";
const CARD_URL = "https://ada.example.org/.well-known/agent-card.json";
const OWNER = "4AbcOwnerAccountAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

let ada: Ed25519PrivateJwk;
let attacker: Ed25519PrivateJwk;
let cardBody: string;
let state: { bound: boolean; agent: AgentRecord | null; badge: boolean; down: boolean; card: string };
const now = Math.floor(Date.now() / 1000);

class FixtureReader implements RegistryReader {
  readonly source: "mcp" | "grpc" = "mcp";
  async ownerOfKey(k: { public_key_hex: string }) {
    if (state.down) throw new RegistryUnavailableError("down");
    return state.bound && k.public_key_hex === publicKeyHex(ada) ? { account: OWNER, raw: {} } : null;
  }
  async agentByExternalReference() {
    if (state.down) throw new RegistryUnavailableError("down");
    return state.agent;
  }
  async agentOf() {
    return state.agent;
  }
  async checkBadge() {
    return { ok: state.badge, detail: state.badge ? "badge_valid: true" : "badge missing", raw: {} };
  }
}

let directoryResp: Awaited<ReturnType<typeof buildDirectoryResponse>>;
const fetcher: SafeFetch = async (url) => {
  if (url === SA) return { status: 200, headers: new Headers(directoryResp.headers), body: new TextEncoder().encode(directoryResp.body) };
  if (url === CARD_URL) return { status: 200, headers: new Headers({ "content-type": "application/json" }), body: new TextEncoder().encode(state.card) };
  return { status: 404, headers: new Headers(), body: new Uint8Array() };
};

function deps(): VerifyDeps {
  return {
    network: TESTNET,
    readers: [new FixtureReader()],
    fetcher,
    nonces: (() => {
      const seen = new Set<string>();
      return {
        async consume(s: string, k: string, n: string) {
          const key = `${s}|${k}|${n}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        },
      };
    })(),
    directories: new MemoryKV(),
    resolutions: new MemoryKV(),
  };
}
const cfg = { ...DEFAULT_CONFIG, siteId: "site-1" };

async function req(key = ada, opts: { url?: string; signatureAgent?: string; validity?: number; created?: number; mutate?: (h: Record<string, string>) => void } = {}) {
  const url = opts.url ?? "https://store.example.org/api/stock?sku=NW-1042";
  const h = await signRequest({ method: "GET", url }, { key, signatureAgent: opts.signatureAgent ?? SA, validitySeconds: opts.validity ?? 60, now: opts.created });
  opts.mutate?.(h);
  return { method: "GET", url, headers: new Headers(h) };
}

beforeEach(async () => {
  ada ??= await generateEd25519Jwk();
  attacker ??= await generateEd25519Jwk();
  directoryResp = await buildDirectoryResponse([ada], "ada.example.org");
  cardBody = JSON.stringify({ name: "Ada", services: [{ name: "web-bot-auth", endpoint: SA, version: "draft-ietf-webbotauth-httpsig-protocol-01" }] });
  state = {
    bound: true,
    badge: true,
    down: false,
    card: cardBody,
    agent: { tokenId: "7", tokenAddress: "TokAddr7", owner: OWNER, agentUri: CARD_URL, metadataHashHex: await sha256Hex(cardBody), agentWallet: OWNER, status: "Active" },
  };
});

describe("verification pipeline: one row per reason", () => {
  it("ok: a valid bound agent is verified with 7 passing checks", async () => {
    const r = await verifyRequest(await req(), cfg, deps());
    expect(r.reason).toBe("ok");
    expect(r.outcome).toBe("verified");
    expect(r.checks.map((c) => c.step)).toEqual(["signature", "key_directory", "key_bound", "agent_registered", "owner_matches", "agent_card", "badge"]);
    expect(r.checks.every((c) => c.ok)).toBe(true);
    expect(r.resolved?.owner).toBe(OWNER);
  });
  it("A1 unsigned: badge header only", async () => {
    const r = await verifyRequest({ method: "GET", url: "https://s.example/x", headers: new Headers({ "x-agent-badge": "TokAddr7" }) }, cfg, deps());
    expect([r.outcome, r.reason]).toEqual(["unverified", "unsigned"]);
  });
  const shapeCases: Array<[string, (h: Record<string, string>) => void]> = [
    ["malformed_signature", (h) => delete h["signature"]],
    ["tag_mismatch", (h) => (h["signature-input"] = h["signature-input"]!.replace('tag="web-bot-auth"', 'tag="other"'))],
    ["missing_component", (h) => (h["signature-input"] = h["signature-input"]!.replace('"@method" ', ""))],
    ["unsupported_alg", (h) => (h["signature-input"] = h["signature-input"]!.replace('alg="ed25519"', 'alg="rsa-pss-sha512"'))],
    ["nonce_missing", (h) => (h["signature-input"] = h["signature-input"]!.replace(/;nonce="[^"]+"/, ""))],
    ["signature_agent_invalid", (h) => (h["signature-agent"] = 'sig1="http://ada.example.org/x"')],
  ];
  for (const [reason, mutate] of shapeCases)
    it(`${reason}`, async () => {
      const r = await verifyRequest(await req(ada, { mutate }), cfg, deps());
      expect(r.reason).toBe(reason);
      expect(r.outcome).toBe("invalid");
    });
  it("missing_component: query string not covered", async () => {
    const r = await verifyRequest(await req(ada, { mutate: (h) => (h["signature-input"] = h["signature-input"]!.replace('"@query" ', "")) }), cfg, deps());
    expect(r.reason).toBe("missing_component");
  });
  it("A4 expired", async () => {
    expect((await verifyRequest(await req(ada, { created: now - 600 }), cfg, deps())).reason).toBe("expired");
  });
  it("not_yet_valid", async () => {
    expect((await verifyRequest(await req(ada, { created: now + 120 }), cfg, deps())).reason).toBe("not_yet_valid");
  });
  it("A14 validity_too_long", async () => {
    const r = await verifyRequest(await req(ada, { mutate: () => {} , validity: 300 }), { ...cfg, maxValiditySeconds: 60 }, deps());
    expect(r.reason).toBe("validity_too_long");
  });
  it("A5 key_not_in_directory: attacker key pointing at Ada's directory", async () => {
    expect((await verifyRequest(await req(attacker), cfg, deps())).reason).toBe("key_not_in_directory");
  });
  it("bad_signature: path changed after signing", async () => {
    const r0 = await req();
    const r = await verifyRequest({ ...r0, url: "https://store.example.org/api/stock?sku=NW-9999" }, cfg, deps());
    expect(r.reason).toBe("bad_signature");
  });
  it("A3 replayed: same request twice", async () => {
    const d = deps();
    const r0 = await req();
    expect((await verifyRequest(r0, cfg, d)).reason).toBe("ok");
    const again = await verifyRequest(r0, cfg, d);
    expect(again.reason).toBe("replayed");
  });
  it("forged requests don't burn nonces (consumed only after signature verification)", async () => {
    const d = deps();
    const r0 = await req();
    const forged = { ...r0, url: "https://store.example.org/api/stock?sku=NW-1" };
    expect((await verifyRequest(forged, cfg, d)).reason).toBe("bad_signature");
    expect((await verifyRequest(r0, cfg, d)).reason).toBe("ok");
  });
  it("A2 unbound_key", async () => {
    state.bound = false;
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("unbound_key");
  });
  it("no_agent", async () => {
    state.agent = null;
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("no_agent");
  });
  it("A10 owner_mismatch: agent transferred", async () => {
    state.agent!.owner = "3OtherOwner";
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("owner_mismatch");
  });
  it("agent_revoked", async () => {
    state.agent!.status = "Revoked";
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("agent_revoked");
  });
  it("card_mismatch: card bytes changed", async () => {
    state.card = cardBody + " ";
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("card_mismatch");
  });
  it("A7 card_signature_agent_mismatch", async () => {
    const other = JSON.stringify({ name: "Ada", services: [{ name: "web-bot-auth", endpoint: "https://evil.example/dir" }] });
    state.card = other;
    state.agent!.metadataHashHex = await sha256Hex(other);
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("card_signature_agent_mismatch");
  });
  it("badge_invalid", async () => {
    state.badge = false;
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("badge_invalid");
  });
  it("registry_unavailable is distinct from an invalid credential", async () => {
    state.down = true;
    const r = await verifyRequest(await req(), cfg, deps());
    expect([r.outcome, r.reason]).toEqual(["unverified", "registry_unavailable"]);
  });
  it("falls back to the next reader (e.g. gRPC) when the first is unavailable", async () => {
    class DownReader extends FixtureReader {
      override async ownerOfKey(): Promise<never> {
        throw new RegistryUnavailableError("mcp down");
      }
    }
    class GrpcFixture extends FixtureReader {
      override readonly source = "grpc" as const;
    }
    const r = await verifyRequest(await req(), cfg, { ...deps(), readers: [new DownReader(), new GrpcFixture()] });
    expect([r.outcome, r.reason]).toEqual(["verified", "ok"]);
    expect(r.checks.find((c) => c.step === "key_bound")?.source).toBe("grpc");
  });
  it("confirms an index's \"not bound\" on the next reader before refusing", async () => {
    class LaggingIndex extends FixtureReader {
      override async ownerOfKey() {
        return null; // the hosted index briefly misses a binding that is on chain
      }
    }
    class GrpcFixture extends FixtureReader {
      override readonly source = "grpc" as const;
    }
    const r = await verifyRequest(await req(), cfg, { ...deps(), readers: [new LaggingIndex(), new GrpcFixture()] });
    expect([r.outcome, r.reason]).toEqual(["verified", "ok"]);
    expect(r.checks.find((c) => c.step === "key_bound")?.source).toBe("grpc");
  });
  it("a \"not bound\" that the chain confirms is refused", async () => {
    state.bound = false;
    class GrpcFixture extends FixtureReader {
      override readonly source = "grpc" as const;
    }
    const r = await verifyRequest(await req(), cfg, { ...deps(), readers: [new FixtureReader(), new GrpcFixture()] });
    expect([r.outcome, r.reason]).toEqual(["invalid", "unbound_key"]);
    expect(r.checks.find((c) => c.step === "key_bound")?.source).toBe("grpc");
  });
  it("keeps the index's \"not bound\" when the chain reader is unavailable", async () => {
    state.bound = false;
    class DownGrpc extends FixtureReader {
      override async ownerOfKey(): Promise<never> {
        throw new RegistryUnavailableError("grpc down");
      }
    }
    const r = await verifyRequest(await req(), cfg, { ...deps(), readers: [new FixtureReader(), new DownGrpc()] });
    expect([r.outcome, r.reason]).toEqual(["invalid", "unbound_key"]);
  });
  it("allow_cached serves a recent good resolution when the registry is down, marked stale", async () => {
    const d = deps();
    expect((await verifyRequest(await req(), { ...cfg, cacheTtlSeconds: 10 }, d)).reason).toBe("ok");
    // expire the entry but keep it within the 10-minute stale window
    for (const k of (d.resolutions as MemoryKV<never>).keys()) {
      const e = (await d.resolutions.get(k))!;
      await d.resolutions.set(k, { ...e, expiresAt: now - 1 });
    }
    state.down = true;
    const r = await verifyRequest(await req(), { ...cfg, failureMode: "allow_cached" }, d);
    expect([r.reason, r.stale]).toEqual(["ok", true]);
  });
  it("directory_signature_invalid: unsigned directory", async () => {
    directoryResp = { ...directoryResp, headers: { ...directoryResp.headers, signature: "", "signature-input": "" } };
    expect((await verifyRequest(await req(), cfg, deps())).reason).toBe("directory_signature_invalid");
  });
  it("directory_unreachable is unverified", async () => {
    const r = await verifyRequest(await req(ada, { signatureAgent: "https://gone.example/dir" }), cfg, deps());
    expect([r.outcome, r.reason]).toEqual(["unverified", "directory_unreachable"]);
  });
});
