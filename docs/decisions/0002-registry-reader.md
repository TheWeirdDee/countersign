# ADR 0002: Reading the Agent Registry through a `RegistryReader`

Status: accepted, 4 December 2026

## Context

The verifier needs four reads from Concordium on every cold request:

- `owner_of_key` from CIS-8;
- `agent_by_external_reference` from CIS-8004;
- the agent's record (card URI, hash and wallet);
- `check_badge`.

Concordium offers two ways to make them:

- the hosted Agent Registry MCP server (`https://agent-registry-mcp.concordium.com/mcp`), with 41 tools and a per-call `network` argument;
- direct gRPC calls to the contracts, using their schemas.

## Decision

Define a small `RegistryReader` interface ([`packages/core/src/registry/types.ts`](../../packages/core/src/registry/types.ts)) with `source: "mcp" | "grpc"`. The verifier takes an ordered list of readers.

The primary implementation is the MCP reader ([`packages/core/src/registry/mcp.ts`](../../packages/core/src/registry/mcp.ts)). It is the path Concordium documents and maintains, and it was confirmed live on testnet on 4 December 2026:

- contract addresses CIS-8 `<12801,0>` and CIS-8004 `<12802,0>`;
- the tool schemas.

Bindings count only when their status is `Active`. The reader tells "not found" (null) apart from "registry unavailable", which throws `RegistryUnavailableError`, so outages are never read as "unbound".

## Consequences

- The verifier is not tied to one transport.
- Update, 5 December 2026: a gRPC reader ([`packages/verify/src/grpc-registry.ts`](../../packages/verify/src/grpc-registry.ts)) calls the two contracts directly through a Concordium node, using the schemas embedded in their modules, and reproduces the badge checks. Local mode uses it as the second reader, so the hosted MCP server is no longer a single point of failure. Checked live against the MCP reader for Ada, Bram, Cleo and the impostor key: all 14 compared fields matched. A unit test covers the fallback.
- If both readers are unreachable, sites fail closed with `registry_unavailable` by default, or opt into `allow_cached`, which keeps using cached results for up to 10 minutes.
- Results are cached for 60 seconds (positive) and 30 seconds (negative), so a revoked binding is seen within a minute.
- Tests use a fixture reader that implements the same interface.
