import { McpClient, McpRegistryReader, TESTNET, DEFAULT_MCP_URL } from "@countersign/core";
import { createCountersign, type CountersignOptions } from "./enforce";
import { nodeSafeFetch } from "./node-fetch";
import { pgStore } from "./pg-store";

/** Local mode on Node: Postgres store, DNS-checked fetcher, hosted Concordium Agent Registry MCP. */
export function localCountersign(site: string, extra: Partial<CountersignOptions> = {}) {
  return createCountersign({
    site,
    store: pgStore,
    fetcher: nodeSafeFetch,
    readers: [new McpRegistryReader(TESTNET, new McpClient(process.env.CONCORDIUM_MCP_URL ?? DEFAULT_MCP_URL))],
    proofUrl: (s, owner, attribute) => `${process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app"}/prove/${s.slug}?owner=${owner}&attribute=${attribute}`,
    ...extra,
  });
}
