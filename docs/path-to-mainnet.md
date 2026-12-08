# Path to mainnet

Countersign runs on Concordium testnet. Moving to mainnet needs configuration changes first; the code doesn't need rewriting. The rest of this page is the work to make it production-grade.

## 1. Switch the network

Every component (verifier, console, agent SDK, facilitator) reads the network from one place, `networkFromEnv()` in [`packages/core/src/registry/types.ts`](../packages/core/src/registry/types.ts). `CONCORDIUM_NETWORK=testnet` is the default. For mainnet, set:

```
CONCORDIUM_NETWORK=mainnet
CONCORDIUM_CIS8_INDEX=10081
CONCORDIUM_CIS8004_INDEX=10082
CONCORDIUM_KEY_NAMESPACE=<the mainnet namespace agreed with Concordium>
X402_NETWORK=ccd:9dd9ca4d19e9393877d2c44b70f89acb
CONCORDIUM_GRPC_HOST=<a mainnet node>
```

There are no built-in mainnet values: if any of the first five is missing, the process stops at start-up rather than reading testnet contracts. The switch is unit-tested ([`packages/core/test/network.test.ts`](../packages/core/test/network.test.ts)).

The owner pages in the browser (sign-in, agent setup, age proof) get the same configuration from the server as a public network description (`publicNetwork()`): the genesis hash the Browser Wallet must be on, the explorer for links (`CONCORDIUM_EXPLORER_URL` overrides it), and the network's name in messages ([`packages/core/test/public-network.test.ts`](../packages/core/test/public-network.test.ts)). Nothing in the browser assumes testnet. A dry run with a mainnet wallet hasn't been done yet; it is part of the canary.

- **Contracts.** CIS-8004 `<10082,0>` and CIS-8 `<10081,0>` instead of `<12802,0>` and `<12801,0>`; check both with the Agent Registry MCP's `contract_info` on mainnet before setting them.
- **x402 network.** `ccd:9dd9ca4d19e9393877d2c44b70f89acb` instead of the testnet genesis hash.
- **Endpoints.** The mainnet gRPC endpoint, and `network: "mainnet"` on Agent Registry MCP calls.
- **Asset.** A mainnet stablecoin PLT instead of CCD, so prices are stable in currency terms. The verifier and the agent SDK already take the asset and its decimals from the x402 requirement.
- **Key namespace.** The CIS-8 namespace for agent keys, `solana:testnet` today, becomes the mainnet equivalent agreed with Concordium (see Standards below).

## 2. Real identities

Agent owners create accounts through Concordium's approved identity providers. Nothing changes in Countersign. A block still covers one owner account: an identity can open several accounts, and Countersign doesn't link them. What mainnet adds is that every account traces to a real, verified person, so a new account can't be made without one.

## 3. Facilitator and the cost gate

Run the facilitator with a funded sponsor account, or use Concordium's or a third-party Concordium x402 facilitator. What is in place on testnet now:

- **Atomic budget reservation.** Each settlement checks the caps and reserves its worst-case fee in one database transaction, under an advisory lock, before anything is submitted: a per-payer hourly cap, a per-merchant daily cap, a daily settlement cap and a daily fee budget (`FACILITATOR_MAX_PER_PAYER_HOUR`, `FACILITATOR_MAX_PER_MERCHANT_DAY`, `FACILITATOR_MAX_PER_DAY`, `FACILITATOR_MAX_FEES_PER_DAY_MICROCCD`). The worst case is the transaction's energy limit times the chain's current energy price plus a margin (`FACILITATOR_PRICE_MARGIN_PCT`, default 25), never below `FACILITATOR_FEE_ESTIMATE_MICROCCD`; a transaction asking for more energy than `FACILITATOR_MAX_ENERGY` (default 1,500; a transfer uses 635) is refused. The sponsor floor (`FACILITATOR_SPONSOR_FLOOR_MICROCCD`) is checked as before. Parallel settlements never exceed a cap ([`apps/facilitator/test/reserve.test.ts`](../apps/facilitator/test/reserve.test.ts), run in CI against PostgreSQL 16).
- **Reconciliation.** The transaction hash (computed from the signed transaction) and its expiry are recorded **before** it is broadcast; if that write fails, nothing is sent. A settlement whose finalization or response was lost stays `submitting` with its hash, and the caller is told it is in progress. `GET /reconcile` (daily cron, and after each successful settlement) and any retry of the same payment read the outcome from the chain and record the real sponsor fee. A transaction the chain has no record of is failed only after its expiry; a row without a hash was never broadcast and is released after 10 minutes.
- **Receipts after a lost response.** When the agent retries the same request with the same signed payment, the verifier asks the facilitator again (idempotent per signed transaction, never a second transfer). If the payment settled, the retry gets the original receipt and the one execution it paid for; a conditional update makes sure only one retry does.
- **Spend report.** `GET /budget` shows the last 24 hours: settlements, fees paid and reserved, fee per settlement, and the configured caps.
- **Agent budgets.** The hosted demo agents keep their daily spend in the database, checked and reserved in one statement, so parallel runs on several serverless instances can't overspend.

The cost gate for the mainnet canary:

1. Measure the cost per successful paid request on mainnet with the launch asset and facilitator. Testnet's 635 energy per sponsored transfer (7.13 test CCD at testnet's rate) is not a mainnet figure: energy is priced in euros and converted at an on-chain rate that differs between networks.
2. Set a minimum price per request so the sponsor's fee is at most an agreed share of it, or pass the fee on to the operator.
3. Agree the daily fee budget and the stop threshold; at the threshold, the charge rule switches to `block` (the rollback below) until it is reviewed.
4. Test before launch: parallel purchases at the caps, a settlement whose response is lost, and finalization delayed past the timeout.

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
- Agent IDP: when Concordium publishes an Agent IDP on testnet, accept an attribute credential presented by the agent itself, alongside the owner-account proof used today, so an owner can grant an attribute to one agent rather than all of them. As of 8 December 2026 the public Agent Registry MCP has no tool for agent credentials.
