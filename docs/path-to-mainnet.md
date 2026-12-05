# Path to mainnet

Countersign runs on Concordium testnet. Moving to mainnet needs configuration changes first; the code doesn't need rewriting. The rest of this page is the work to make it production-grade.

## 1. Switch the network

- **Contracts.** CIS-8004 `<10082,0>` and CIS-8 `<10081,0>` instead of `<12802,0>` and `<12801,0>`. Add a `MAINNET` network config next to `TESTNET` in [`packages/core/src/registry/types.ts`](../packages/core/src/registry/types.ts), after checking both addresses with the Agent Registry MCP's `contract_info` on mainnet.
- **x402 network.** `ccd:9dd9ca4d19e9393877d2c44b70f89acb` instead of the testnet genesis hash.
- **Endpoints.** The mainnet gRPC endpoint, and `network: "mainnet"` on Agent Registry MCP calls.
- **Asset.** A mainnet stablecoin PLT instead of CCD, so prices are stable in currency terms. The verifier and the agent SDK already take the asset and its decimals from the x402 requirement.
- **Key namespace.** The CIS-8 namespace for agent keys, `solana:testnet` today, becomes the mainnet equivalent agreed with Concordium (see Standards below).

## 2. Real identities

Agent owners create accounts through Concordium's approved identity providers. Nothing changes in Countersign. Because every mainnet account traces to a real identity, an owner ban costs much more to evade there than on testnet.

## 3. Facilitator

Run the facilitator with a funded sponsor account and per-merchant fee credit, or use Concordium's or a third-party Concordium x402 facilitator. The sponsor floor and the per-payer and per-day limits are already configurable (`FACILITATOR_SPONSOR_FLOOR_MICROCCD`, `FACILITATOR_MAX_PER_PAYER_HOUR`, `FACILITATOR_MAX_PER_DAY`).

## 4. Distribution

- A Cloudflare Worker template ([`examples/worker`](../examples/worker/)), so any Cloudflare site can use Countersign without touching its origin.
- npm packages for Node and Next.js, published after the hackathon.
- Submissions to the Akamai and DataDome partner programmes as a Web Bot Auth policy source.

## 5. Hardening

- An external security review of `@countersign/core`.
- SLOs: verify p95 of 25 ms or less with a warm cache. The testnet measurement was 14 ms; see [RESULTS.md](../RESULTS.md).
- Multi-region Postgres, or a KV cache for edge deployments.
- Export of decision logs to a SIEM as JSON Lines.
- Key rotation for the anchor and sponsor accounts, held in a KMS rather than environment variables.

## 6. Pilots

Run two merchants for 30 days: a paid data API and an online store. Measure the agent requests that were blocked before and are allowed now, and the revenue they bring.

## 7. Standards

- Propose the `web-bot-auth` Agent Card service entry and the CIS-8 Ed25519 binding pattern for Concordium's docs.
- Contribute an x402 extension for agent-wallet matching (the payer must be the agent's registered wallet), alongside x402-foundation issue #4182.
- Track the IETF Web Bot Auth drafts, and update the verifier as the protocol draft moves past -01.
