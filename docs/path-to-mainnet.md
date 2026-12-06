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

The stages, with the exit criteria for each, are on the [roadmap page](https://countersign-live.vercel.app/roadmap).

### First pilot: one paid data API, one endpoint, one developer

- **Who.** One operator of a paid data API (prices, stock or market data) that already gets agent traffic and blocks or rate-limits it by IP today.
- **Scope.** One endpoint behind Countersign in local mode, for 30 days, with one rule: verified owners pay a fixed price per request with x402; unsigned and failed requests keep today's behaviour.
- **Onboarding.** Their developer follows [`examples/protect-hono`](../examples/protect-hono/) and [quickstart-site.md](quickstart-site.md) without our help. We watch, note every place they get stuck, and fix the docs before anyone else starts.
- **First measurements.**
  1. Time from clone to the first verified request on their endpoint (target: under 30 minutes).
  2. Payment success rate: settled payments over 402 responses that an agent tried to pay (target: 99% or better).
  3. Verification latency with a warm cache (target: p95 of 25 ms or less).
  4. False refusals: verified owners refused for anything other than their own rule (target: none).
- **Safe default.** The site's registry failure mode stays `fail_closed` for paid routes, so an outage refuses requests instead of letting them through.
- **Rollback, rehearsed before launch.** Rollback never removes the middleware, because that would leave the endpoint unprotected. Instead the operator disables paid access (changes the charge rule to `block`) and restores the protection the endpoint had before the pilot: their previous API-key or IP policy, kept in place behind Countersign for the pilot's length. Decisions stay in their database. We rehearse this once on testnet with their developer before the pilot starts, and time it.
- **Before real money.** Sponsor budget and per-payer limits set, key rotation for the sponsor account in a KMS, payment deduplication checked under retries (already tested on testnet), separate databases per tenant, and an on-call contact for the operator.

### After that

A second pilot with an online store, measuring the agent requests that were blocked before and are allowed now, and the revenue they bring.

## 7. Standards

- Propose the `web-bot-auth` Agent Card service entry and the CIS-8 Ed25519 binding pattern for Concordium's docs.
- Contribute an x402 extension for agent-wallet matching (the payer must be the agent's registered wallet), alongside x402-foundation issue #4182.
- Track the IETF Web Bot Auth drafts, and update the verifier as the protocol draft moves past -01.
