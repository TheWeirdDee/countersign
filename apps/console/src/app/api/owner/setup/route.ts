import { networkFromEnv, sha256Hex } from "@countersign/core";
import { currentOwner, fetchUntrusted, registry } from "@/lib/owner";

/** The Concordium network this deployment reads (CONCORDIUM_NETWORK; testnet by default). */
const NET = networkFromEnv();
export const dynamic = "force-dynamic";

const HEX64 = /^[0-9a-f]{64}$/;
const n = { network: NET.network };

async function ed25519Verify(pkHex: string, sigHex: string, msgHex: string) {
  const h = (x: string) => Uint8Array.from(Buffer.from(x, "hex"));
  try {
    const key = await crypto.subtle.importKey("raw", h(pkHex), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, h(sigHex), h(msgHex));
  } catch {
    return false;
  }
}

function bad(error: string, status = 400) {
  return Response.json({ error }, { status });
}
async function tool(name: string, args: Record<string, unknown>) {
  const { result, error } = await registry().call(name, { ...n, ...args });
  if (error !== undefined) throw new Error(`${name}: ${error}`);
  return result as any;
}
const schemas = new Map<string, Promise<string>>();
/**
 * Attach the contract's embedded schema (base64) so the Browser Wallet can encode parameter_json, and check that
 * encoding equals the registry's parameter_hex: the wallet then signs exactly the bytes the registry built.
 */
async function forWallet(built: { contract_address: { index: number; subindex: number }; receive_name: string; parameter_json: unknown; parameter_hex: string; suggested_energy?: number }) {
  const sdk = await import("@concordium/web-sdk");
  const { grpcClient } = await import("@countersign/agent/concordium");
  const key = `${built.contract_address.index},${built.contract_address.subindex}`;
  if (!schemas.has(key)) {
    schemas.set(key, (async () => {
      const client = grpcClient();
      const info = await client.getInstanceInfo(sdk.ContractAddress.create(BigInt(built.contract_address.index), BigInt(built.contract_address.subindex)));
      const schema = await client.getEmbeddedSchema(info.sourceModule);
      if (!schema) throw new Error("contract has no embedded schema");
      return Buffer.from(new Uint8Array(schema.buffer)).toString("base64");
    })().catch((e) => {
      schemas.delete(key);
      throw e;
    }));
  }
  const schemaB64 = await schemas.get(key)!;
  const [contractName, entrypoint] = built.receive_name.split(".");
  const raw = Buffer.from(schemaB64, "base64");
  const encoded = sdk.serializeUpdateContractParameters(sdk.ContractName.fromString(contractName!), sdk.EntrypointName.fromString(entrypoint!), built.parameter_json as never, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  if (sdk.Parameter.toHexString(encoded) !== built.parameter_hex) throw new Error("parameter encoding mismatch; not sending this to the wallet");
  return {
    contractIndex: built.contract_address.index,
    contractSubindex: built.contract_address.subindex,
    receiveName: built.receive_name,
    parameterJson: built.parameter_json,
    energy: built.suggested_energy ?? 30000,
    schemaB64,
  };
}

const httpsUrl = (u: unknown) => {
  try {
    const x = new URL(String(u));
    return x.protocol === "https:" ? x.toString() : null;
  } catch {
    return null;
  }
};

/**
 * Builds each on-chain step of agent setup for the signed-in owner, using the Agent Registry's sign-ready builders.
 * The owner's Browser Wallet signs and submits what this returns; the console never holds a key.
 */
export async function POST(req: Request) {
  const owner = await currentOwner();
  if (!owner) return bad("Sign in with your Browser Wallet first.", 401);
  let j: Record<string, any>;
  try {
    j = await req.json();
  } catch {
    return bad("Body must be JSON.");
  }
  const pk = String(j.publicKeyHex ?? "").toLowerCase();
  if (j.step !== "set_uri" && !HEX64.test(pk)) return bad("publicKeyHex must be the agent's 32-byte Ed25519 public key in hex.");
  const extKey = { namespace: NET.keyNamespace, key_type: "ed25519", public_key_hex: pk };
  const ref = { contract_address: NET.cis8, kind: "Cis8", key: extKey };
  try {
    switch (j.step) {
      case "status": {
        const bound = await tool("owner_of_key", { external_key: extKey });
        const boundTo = bound && bound.status === "Active" ? (bound.owner ?? null) : null;
        const agent = await tool("agent_by_external_reference", { external_reference: ref });
        let card: { served: boolean; sha256?: string; matches?: boolean } | null = null;
        if (agent?.agent_uri) {
          try {
            const { text: body } = await fetchUntrusted(String(agent.agent_uri));
            const sha = await sha256Hex(body);
            card = { served: true, sha256: sha, matches: sha === String(agent.metadata_hash_hex ?? "").toLowerCase() };
          } catch {
            card = { served: false };
          }
        }
        const badge = agent?.token_address ? await tool("check_badge", { id: agent.token_address }) : null;
        return Response.json({
          owner,
          boundTo,
          agent: agent ? { tokenId: String(agent.token_id), tokenAddress: agent.token_address, agentUri: agent.agent_uri ?? null, metadataHash: agent.metadata_hash_hex ?? null, agentWallet: agent.agent_wallet ?? null, owner: agent.owner_account } : null,
          card,
          badgeValid: badge ? badge.badge_valid === true : null,
          badgeIssues: badge?.issues ?? [],
        });
      }
      case "canonical": {
        const c = await tool("build_cis8_canonical_bytes", {
          concordium_account: owner,
          external_namespace: NET.keyNamespace,
          external_key_namespace: NET.keyNamespace,
          external_key_type: "ed25519",
          external_public_key_hex: pk,
          proof_scheme: "solana-ed25519",
        });
        return Response.json({ bytesHex: c.bytes_hex });
      }
      case "bind": {
        const sig = String(j.signatureHex ?? "").toLowerCase();
        if (!/^[0-9a-f]{128}$/.test(sig)) return bad("signatureHex must be a 64-byte Ed25519 signature in hex.");
        // Check the key's signature here, so the wallet is never asked to pay for a transaction the contract rejects.
        const canon = await tool("build_cis8_canonical_bytes", { concordium_account: owner, external_namespace: NET.keyNamespace, external_key_namespace: NET.keyNamespace, external_key_type: "ed25519", external_public_key_hex: pk, proof_scheme: "solana-ed25519" });
        const ok = await ed25519Verify(pk, sig, String(canon.bytes_hex));
        if (!ok) return bad("That signature wasn't made by this key over the binding statement.");
        const built = await tool("build_cis8_register", { sender: owner, external_key: extKey, proof: { scheme: "solana-ed25519", signature_hex: sig }, metadata: [{ key: "purpose", value: "web-bot-auth" }] });
        return Response.json({ tx: await forWallet(built) });
      }
      case "register": {
        const bound = await tool("owner_of_key", { external_key: extKey });
        if (!(bound && bound.status === "Active" && bound.owner === owner)) return bad("Bind the key to your account first (step 3).", 409);
        const built = await tool("build_register", { sender: owner, external_reference: ref });
        return Response.json({ tx: await forWallet(built) });
      }
      case "card": {
        const signatureAgent = httpsUrl(j.signatureAgent);
        const cardUrl = httpsUrl(j.cardUrl);
        if (!signatureAgent || !cardUrl) return bad("The key directory and card addresses must be https URLs.");
        const name = String(j.name ?? "").trim().slice(0, 80);
        if (!name) return bad("Give the agent a name.");
        const agent = await tool("agent_by_external_reference", { external_reference: ref });
        if (!agent) return bad("Register the agent first.");
        if (agent.owner_account !== owner) return bad("This agent belongs to another account.", 403);
        const base = await tool("build_agent_card", {
          name,
          description: String(j.description ?? "").slice(0, 500) || `${name}, an AI agent with a verified owner on Concordium.`,
          agent_uri: cardUrl,
          owner_account: owner,
          agent_wallet: agent.agent_wallet ?? owner,
          token_id: String(agent.token_id),
          skills: [],
          services: { "web-bot-auth": signatureAgent },
        });
        const card = JSON.parse(base.agent_card_json);
        const services = Array.isArray(card.services) ? card.services.filter((s: { name?: string }) => s?.name !== "web-bot-auth") : [];
        services.push({ name: "web-bot-auth", endpoint: signatureAgent, version: "draft-ietf-webbotauth-httpsig-protocol-01" });
        card.services = services;
        const cardBytes = JSON.stringify(card, null, 2);
        return Response.json({ tokenId: String(agent.token_id), cardBytes, sha256: await sha256Hex(cardBytes) });
      }
      case "set_uri": {
        const cardUrl = httpsUrl(j.cardUrl);
        const sha = String(j.sha256 ?? "").toLowerCase();
        if (!cardUrl || !HEX64.test(sha) || !/^\d+$/.test(String(j.tokenId ?? ""))) return bad("tokenId, cardUrl and sha256 are required.");
        const current = await tool("agent_of", { token_id: String(j.tokenId) });
        if (current?.owner_account !== owner) return bad("This agent belongs to another account.", 403);
        const fetched = await fetchUntrusted(cardUrl).catch(() => null);
        const served = fetched && fetched.status === 200 ? await sha256Hex(fetched.text) : null;
        if (served !== sha) return bad(`The card at ${cardUrl} doesn't match yet. Publish the exact bytes, then try again.`, 409);
        const built = await tool("build_set_agent_uri", { sender: owner, token_id: String(j.tokenId), agent_uri: cardUrl, metadata_hash_hex: sha });
        return Response.json({ tx: await forWallet(built) });
      }
      default:
        return bad("Unknown step.");
    }
  } catch (e) {
    return bad((e as Error).message, 502);
  }
}
