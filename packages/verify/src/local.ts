import { McpClient, McpRegistryReader, TESTNET, DEFAULT_MCP_URL } from "@countersign/core";
import { createCountersign, type CountersignOptions } from "./enforce";
import { nodeSafeFetch } from "./node-fetch";
import { pgStore } from "./pg-store";
import { GrpcRegistryReader } from "./grpc-registry";

/** Local mode on Node: Postgres store, DNS-checked fetcher, hosted Agent Registry MCP with direct gRPC as the fallback. */
export function localCountersign(site: string, extra: Partial<CountersignOptions> = {}) {
  return createCountersign({
    site,
    store: pgStore,
    fetcher: nodeSafeFetch,
    readers: [new McpRegistryReader(TESTNET, new McpClient(process.env.CONCORDIUM_MCP_URL ?? DEFAULT_MCP_URL)), new GrpcRegistryReader(TESTNET)],
    proofUrl: (s, owner, attribute) => `${process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app"}/prove/${s.slug}?owner=${owner}&attribute=${attribute}`,
    ...extra,
  });
}
