#!/usr/bin/env -S npx tsx
/**
 * Countersign MCP server (stdio). Gives any MCP-capable agent one tool, `countersigned_fetch`: the request is signed
 * with the agent's Web Bot Auth key, and x402 prices are paid from the agent's wallet within a budget.
 *
 * Configure with environment variables:
 *   COUNTERSIGN_KEY_FILE          path to the agent's private Ed25519 JWK (from `countersign init`)
 *   COUNTERSIGN_SIGNATURE_AGENT   the agent's key directory URL
 *   COUNTERSIGN_WALLET_FILE       optional: wallet export or { address, signKeyHex } file, enables x402 payments
 *   COUNTERSIGN_MAX_PER_REQUEST   optional, default 0.05 (per asset, display units)
 *   COUNTERSIGN_MAX_PER_DAY       optional, default 1
 *
 * Example client config:
 *   { "command": "npx", "args": ["tsx", "packages/mcp/src/server.ts"], "env": { "COUNTERSIGN_KEY_FILE": "…", … } }
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createSignedFetch, MemoryLedger, type PaymentRecord, type RefusalEvent } from "@countersign/agent";
import { loadAgentKey, loadWalletFile } from "@countersign/agent/node";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const key = await loadAgentKey(env("COUNTERSIGN_KEY_FILE"));
const signatureAgent = env("COUNTERSIGN_SIGNATURE_AGENT");
const walletFile = process.env.COUNTERSIGN_WALLET_FILE;
const perReq = process.env.COUNTERSIGN_MAX_PER_REQUEST ?? "0.05";
const perDay = process.env.COUNTERSIGN_MAX_PER_DAY ?? "1";
const ledger = new MemoryLedger();

let payments: Parameters<typeof createSignedFetch>[0]["payments"];
if (walletFile) {
  const { concordiumPaymentScheme } = await import("@countersign/agent/pay");
  const wallet = await loadWalletFile(walletFile);
  const assets = ["CCD", "USDR", "EURR"];
  payments = {
    scheme: concordiumPaymentScheme(wallet),
    budget: { maxPerRequest: Object.fromEntries(assets.map((a) => [a, perReq])), maxPerDay: Object.fromEntries(assets.map((a) => [a, perDay])) },
    ledger,
  };
}

const server = new McpServer({ name: "countersign", version: "0.1.0" });

server.registerTool(
  "countersigned_fetch",
  {
    title: "Countersigned fetch",
    description:
      "HTTP request signed with this agent's Web Bot Auth key, so sites running Countersign can verify the agent's owner on Concordium. " +
      "If the site asks for an x402 payment and a wallet is configured, it pays within the budget (refusing prices above max_price or the configured limits). " +
      "Refusals come back with a machine-readable `reason` (see Countersign reason codes).",
    inputSchema: {
      url: z.string().url().describe("https URL to call"),
      method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
      headers: z.record(z.string(), z.string()).optional().describe("Extra request headers"),
      body: z.string().optional().describe("Request body (sent as-is; bound to the signature by Content-Digest)"),
      max_price: z.union([z.string(), z.number()]).optional().describe("Highest price to pay for this one call, in the asset's display units, e.g. \"0.05\""),
    },
  },
  async ({ url, method, headers, body, max_price }) => {
    if (!url.startsWith("https://")) return { isError: true, content: [{ type: "text", text: "Only https URLs are allowed." }] };
    const refusals: RefusalEvent[] = [];
    const paid: PaymentRecord[] = [];
    const f = createSignedFetch({ key, signatureAgent, payments, onRefusal: (e) => void refusals.push(e), onPayment: (p) => void paid.push(p) });
    const res = await f(url, { method, headers, body, maxPrice: max_price === undefined ? undefined : String(max_price) });
    const text = await res.text();
    const out = {
      status: res.status,
      countersign: res.headers.get("countersign-result"),
      contentType: res.headers.get("content-type"),
      payment: paid[0] ?? null,
      refusals,
      body: text.length > 20_000 ? `${text.slice(0, 20_000)}… (${text.length} bytes, truncated)` : text,
    };
    return { isError: res.status >= 400, content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  },
);

await server.connect(new StdioServerTransport());
console.error(`countersign MCP server ready (signature agent ${signatureAgent}${payments ? ", payments on" : ""})`);
