# Countersign

[![CI](https://github.com/TheWeirdDee/countersign/actions/workflows/ci.yml/badge.svg)](https://github.com/TheWeirdDee/countersign/actions/workflows/ci.yml) [![E2E](https://github.com/TheWeirdDee/countersign/actions/workflows/e2e.yml/badge.svg)](https://github.com/TheWeirdDee/countersign/actions/workflows/e2e.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/TheWeirdDee/countersign/badge)](https://scorecard.dev/viewer/?uri=github.com/TheWeirdDee/countersign) [![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)

## What it does and who needs it

**Agent access control for websites and APIs.** Countersign lets your site allow, charge or block AI agents by the verified person who answers for them.

- **API and website operators** (the main audience): let paying agents in and keep scrapers out, with rules by owner rather than by IP. Middleware for Hono, Express and Next.js, or a Cloudflare Worker with no database.
- **Agent builders:** register an agent on Concordium so sites that check can let it in, and pay per request within a budget.

Countersign checks a Web Bot Auth signature on every agent request, traces the signing key on Concordium to an identity-verified owner and their registered agent, and applies your rule: allow, charge per request with x402, rate-limit or block the owner (every agent bound to that owner's account, not just one bot).

Live demo: https://countersign-live.vercel.app · New here? The [guide](https://countersign-live.vercel.app/guide) walks through everything end to end. Everything runs on Concordium **testnet**. The demo store, Northwind Supply, is labelled as a demo: its orders are not real and nothing ships.

## For reviewers: start here

| | Where | What you'll see |
|---|---|---|
| **Compare live** | [/compare](https://countersign-live.vercel.app/compare) | Ada's signed request gets 200; a copy of her valid badge, signed with another key, gets 403 `bad_signature`. A badge-only check lets both in. |
| **Run all five scenarios** | [/try](https://countersign-live.vercel.app/try) | The comparison, payments in both directions, blocking an owner account, Ada planning and buying, and the age check with Concordium ID. Every row links to its decision. |
| **Watch the demo** | [youtu.be/4sFMc0rm7yk](https://youtu.be/4sFMc0rm7yk) | The same flows, narrated, in 2 minutes 25 seconds, including the age check from refused to allowed. |
| **View on-chain proof** | [/evidence](https://countersign-live.vercel.app/evidence) | Every claim one click from its proof: live decisions, both payment receipts with the decisions they paid for, the anchored record, the age proof, measured results. |

Everything runs on Concordium **testnet**.

## The problem: a valid badge doesn't prove who sent the request

Sites can't tell a customer's shopping agent from a scraper, because a user-agent string or a copied badge proves nothing about who is behind the request. So they block agents by default, and the agents that would have bought something are turned away with the scrapers. Signing requests (Web Bot Auth) proves which key sent them, but a key alone doesn't say who answers for it, so a site still can't hold anyone to account or ban the person rather than the bot.

Evidence: on 1 July 2025 Cloudflare announced it was [changing the default to block AI crawlers unless they pay creators](https://blog.cloudflare.com/content-independence-day-no-ai-crawl-without-compensation/), and the IETF is standardising signed agent requests in [Web Bot Auth](https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/).

## What happens in the demo

Two minutes, nothing to install:

1. **Compare.** Open [Compare](https://countersign-live.vercel.app/compare) and press *Run both requests*. Ada gets **200**. An impostor holding her valid, copied badge, signing with a different key, gets **403** `bad_signature`. A badge-only check lets both in.
2. **Pay.** In [Try it](https://countersign-live.vercel.app/try), *Pay per request*: the store answers **402** with a price of 0.01 test CCD, Ada pays from her registered wallet with the fee paid by a sponsor, and the retry gets **200**. Receipt: [`b5f95555…` on CCDExplorer](https://ccdexplorer.io/testnet/transaction/b5f955552dee9ceb9bb50297303aa0ccd9185e6fa62aa6cf0de2be1dd785e869).
3. **Block an owner account.** *Block the owner account*: Bram and Ada are registered to one owner account. Blocking that account stops both; Cleo, registered to a different account, carries on. The scenario runs on an isolated copy of the store (site `northwind-ban`), so it never refuses other visitors' requests.
4. **Inspect.** Every row links to its decision in the [demo console](https://countersign-live.vercel.app/app/sites/northwind/traffic): what happened, why, the rule that applied, and each check with its source on Concordium. Decisions are hash-chained and the chain head is [anchored on chain](https://countersign-live.vercel.app/app/sites/northwind/record).

## Quickstart

- **Protect one API endpoint (about 10 minutes, needs PostgreSQL 14+ with UTF8: a plain local PostgreSQL 16 or Neon both work):** [`examples/protect-hono`](examples/protect-hono/). Create a site with `pnpm site create`, protect one endpoint, and see an unsigned request and a copied identity refused and a registered agent accepted.
- **Register an agent in the browser:** [Your agents](https://countersign-live.vercel.app/app/owner), with the Concordium Browser Wallet on testnet. Wallet setup is in the [guide](https://countersign-live.vercel.app/guide#wallet).
- **Register an agent from the command line:** [docs/quickstart-agent.md](docs/quickstart-agent.md).

### Add it to your site

Sites are created by the operator with `pnpm site create <slug> --name ... --host ...`; API keys for remote mode with `pnpm site key <slug>`, revoked with `pnpm site revoke <prefix>` ([`apps/console/scripts/site.ts`](apps/console/scripts/site.ts)). There is no self-serve sign-up yet. A complete, tested walk-through: [`examples/protect-hono`](examples/protect-hono/).

**Hono or any Node server** (local mode, your own Postgres):

```ts
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const cs = localCountersign("my-site");
app.use("/api/*", countersign(cs));
app.get("/api/data", (c) => c.json({ owner: c.get("countersign").owner?.account }));
```

**Next.js route handler:**

```ts
import { withCountersign } from "@countersign/verify/next";
import { localCountersign } from "@countersign/verify/local";

export const GET = withCountersign(localCountersign("my-site"), async (req, { countersign }) =>
  Response.json({ agent: countersign.agent?.name }));
```

**Express:**

```ts
import express from "express";
import { countersignExpress } from "@countersign/verify/express";
import { localCountersign } from "@countersign/verify/local";

const app = express();
app.use(express.raw({ type: "*/*" })); // the exact body bytes are bound by Content-Digest
app.use("/api", countersignExpress(localCountersign("my-site")));
```

**Cloudflare Worker** (remote mode, no database on your side): [`examples/worker/`](examples/worker/) puts Countersign in front of any origin. Each request is checked by the console's `POST /api/v1/verify` with a site API key. It was run in `workerd` (`wrangler dev`) in front of the live store, with the results in its README; it isn't deployed to a Cloudflare account for the demo.

Rules (allow, charge, rate-limit, require an owner proof, ban an owner) are set in the console of your own deployment, with a dry run against recent traffic; the public console is a read-only demo. Refusals are `application/problem+json` with a stable [reason code](docs/reference/reason-codes.md). Quickstart: [docs/quickstart-site.md](docs/quickstart-site.md).

### Set up your agent

From a clone of this repository (the packages are not published to npm):

```
pnpm countersign init --name my-agent
pnpm countersign setup --name my-agent --owner ./owner-wallet.json \
  --signature-agent https://my-agent.example/.well-known/http-message-signatures-directory \
  --card-url https://my-agent.example/.well-known/agent-card.json --card-out ./agent-card.ts
```

`setup` binds the key to your account (CIS-8), writes the Agent Card, registers the agent (CIS-8004), sets its payment wallet and checks the badge, all as testnet transactions. Then sign requests with `createSignedFetch()` from `@countersign/agent`, with an optional wallet and budget for x402 prices. Any MCP client can do the same through [`packages/mcp`](packages/mcp/src/server.ts) (`countersigned_fetch`). Guide: [docs/quickstart-agent.md](docs/quickstart-agent.md), and on the live site, [Set up your agent](https://countersign-live.vercel.app/app/agents).

**In the browser:** [Your agents](https://countersign-live.vercel.app/app/owner) signs you in with the Concordium Browser Wallet (a signed message, not a transaction). It lists the agents your account owns with a live badge check, shows every refusal of your agents in the last 7 days with the reason, and adds an agent step by step: the key is made in your browser and each on-chain step is built by the Agent Registry and submitted by your wallet. Setting the payment wallet still needs the CLI, because it needs a raw account signature that the Browser Wallet doesn't produce.

**Example agents:** [`examples/agents/`](examples/agents/) has Ada (pays for stock), Bram (rate-limited with his owner), Cleo (pays another agent) and an impostor (refused), each runnable with `pnpm start`. The MCP server was exercised with MCP Inspector; see [docs/reference/mcp.md](docs/reference/mcp.md).

The demo's Ada plans purchases with a language model (any OpenAI-compatible endpoint; the demo uses `openai/gpt-oss-120b` on Groq). She reads the catalogue, pays for live stock checks and places an order. Try it at [/try](https://countersign-live.vercel.app/try).

### Run the whole demo locally

This runs the whole demo (console, store, agent host, facilitator). To protect your own API you need much less: see [`examples/protect-hono`](examples/protect-hono/).

You need, before the commands:

- Node 22+ and pnpm 11.
- A PostgreSQL 14+ database with UTF8 encoding: `DATABASE_URL`. Hosts ending in `.neon.tech` use Neon's WebSocket driver; any other host (a local PostgreSQL 16, Docker, a managed server) uses plain TCP. `DATABASE_DRIVER=pg|neon` overrides the guess. CI runs the protect-an-API quickstart against `postgres:16` on every push.
- Funded testnet accounts, exported from the Concordium Browser Wallet (test CCD comes from its faucet): a sponsor for transaction fees (`FACILITATOR_SPONSOR_*`), a paying agent wallet (`ADA_WALLET_*`), and optionally an anchor account (`ANCHOR_*`).
- Agent keys (`ADA_AGENT_JWK` and the others) from `pnpm countersign init`. The demo agents' registrations on testnet are tied to the maintainer's keys, so with your own keys you register your own agents ([Set up your agent](#set-up-your-agent)).
- Optional: an OpenAI-compatible endpoint for Ada's planner (`LLM_*`).

`.env.example` lists every variable with a comment.

```
git clone https://github.com/TheWeirdDee/countersign && cd countersign
cp .env.example .env.local   # fill in the testnet values listed inside
pnpm install --frozen-lockfile
pnpm migrate && pnpm seed    # Postgres schema, demo sites, rules and an admin user
pnpm dev                     # console :3000, store :3001, agent-host :3002, facilitator :8402
```

What success looks like: `pnpm dev` prints four listening addresses. Open http://localhost:3000/try and run *Ada vs an impostor*: one row 200 *Verified*, one row 403 *Signature doesn't verify*. Each row links to its trace in the local console.

## How it works and what's on Concordium

### How it works

1. **The agent signs.** Each request carries an HTTP Message Signature (RFC 9421) from the agent's Ed25519 key, and a `Signature-Agent` header pointing to the agent's signed key directory.
2. **Countersign traces the key to an identity-verified owner account.** It verifies the signature and the directory, then asks Concordium: which account bound this key (CIS-8), which registered agent uses it (CIS-8004), and does the agent's on-chain card and badge match? Concordium accounts belong to identity-verified people.
3. **Your rule decides.** Allow, charge per request with x402, rate-limit or ban the owner. A ban applies to every agent bound to that owner's account. Each decision is written to a hash chain that is anchored on Concordium, with a plain-words explanation.

```mermaid
sequenceDiagram
    participant A as Agent (Ada)
    participant S as Site + Countersign
    participant D as Agent's key directory
    participant C as Concordium (Agent Registry)
    participant F as x402 facilitator
    A->>S: GET /api/stock (Signature, Signature-Input, Signature-Agent)
    S->>D: fetch signed key directory (cached)
    S->>S: verify RFC 9421 signature, nonce, expiry
    S->>C: owner_of_key (CIS-8), agent_by_external_reference (CIS-8004), card hash, badge
    C-->>S: owner account, agent token, agent wallet
    S->>S: rules: allow / charge / rate-limit / ban owner
    alt charge rule
        S-->>A: 402 PAYMENT-REQUIRED
        A->>S: retry with signed x402 payment from the agent's registered wallet
        S->>F: verify and settle (sponsored transaction)
        F->>C: transfer CCD
    end
    S-->>A: 200 + Countersign-Result (or 403 problem+json with a reason code)
```

### What's on Concordium

| Concordium component | What Countersign uses it for | Where |
|---|---|---|
| Concordium ID (identity-verified accounts) | The owner every decision is about. Sites can also ask the owner to prove an attribute (18 or older) with a zero-knowledge proof from the Browser Wallet. | [`apps/console/src/lib/proofs.ts`](apps/console/src/lib/proofs.ts), [`apps/console/src/app/prove/`](apps/console/src/app/prove/) |
| CIS-8 key binding `<12801,0>` | Binds the agent's Ed25519 Web Bot Auth key to the owner's account; `owner_of_key` tells the verifier who answers for a key | [`packages/core/src/pipeline.ts`](packages/core/src/pipeline.ts), [`packages/agent/src/setup/setup.ts`](packages/agent/src/setup/setup.ts) |
| CIS-8004 agent registration `<12802,0>`, Agent Card and badge | Registers the agent with its card hash and payment wallet; the verifier checks the served card against the on-chain hash and checks the badge | [`packages/core/src/pipeline.ts`](packages/core/src/pipeline.ts), [`packages/agent/src/setup/setup.ts`](packages/agent/src/setup/setup.ts) |
| Agent Registry MCP (hosted) | Read path for all registry lookups | [`packages/core/src/registry/mcp.ts`](packages/core/src/registry/mcp.ts) |
| x402 `exact` scheme with sponsored transactions | Pay-per-request in **CCD**; a sponsor account pays the transaction fee, and the payer must be the agent's registered wallet. Protocol-level tokens (PLTs) are supported by the scheme but not used here: the demo charges CCD (see [ADR 0004](docs/decisions/0004-asset.md)). | [`apps/facilitator/`](apps/facilitator/), [`packages/verify/src/enforce.ts`](packages/verify/src/enforce.ts), [`packages/verify/src/facilitator.ts`](packages/verify/src/facilitator.ts), [`packages/agent/src/pay.ts`](packages/agent/src/pay.ts) |
| RegisterData anchors | The head of each site's decision hash chain is written on-chain so records can't be rewritten unnoticed | [`apps/console/src/lib/record.ts`](apps/console/src/lib/record.ts), [`packages/core/src/chain.ts`](packages/core/src/chain.ts) |

Real testnet transactions from the demo:

- Ada's key binding: [`dfbe7d91…`](https://ccdexplorer.io/testnet/transaction/dfbe7d914327027449ca5c5cbeede02c7aad4bb1f19c2d482c1ef0f03308774a). Ada's registration: [`1e86a049…`](https://ccdexplorer.io/testnet/transaction/1e86a04998f7bbc4cd0948cf23029588c2da69762967c43e1eb4df24dee9e3f2). Bram's registration: [`22a14b95…`](https://ccdexplorer.io/testnet/transaction/22a14b957eddbacd2a1e37f16b2f0ce3bdab9aaae513ed70469cfb77f518b517). Cleo's registration: [`33721e09…`](https://ccdexplorer.io/testnet/transaction/33721e096b0ff19c2c1e13220a604c6ecb65efb96641f5141551a152b4d31235).
- Ada pays the store 0.01 CCD for live stock: [`b5f95555…`](https://ccdexplorer.io/testnet/transaction/b5f955552dee9ceb9bb50297303aa0ccd9185e6fa62aa6cf0de2be1dd785e869). Cleo pays Ada's own Countersign-protected `/quote` endpoint 0.02 CCD: [`752f88f0…`](https://ccdexplorer.io/testnet/transaction/752f88f03782035abce347120a653bef2b3d63c547c03734b428e11f977cc269).
- Decision-record anchors: Northwind, records 1–106: [`d8607d8f…`](https://ccdexplorer.io/testnet/transaction/d8607d8f0e860114df020f7ca0a7c8e184ca1f46436948f7cef5600a8baa1f84). Ada's quote site: [`a92432b4…`](https://ccdexplorer.io/testnet/transaction/a92432b4d0e70cf6cbe807bc44d93f6b8706cf6444bf3cda9a4d1e7088abdff0).

### Agents on other chains, and finding them

An agent doesn't move to Concordium. Countersign needs only one record there: the CIS-8 binding between the agent's signing key and its owner's identity-verified account, plus the agent's CIS-8004 registration. The agent keeps its key, wallet and code wherever it runs.

- **Keys.** Requests are signed with Ed25519 (Web Bot Auth). The demo binds its keys in CIS-8's `solana:testnet` namespace, so an agent that already holds a Solana key can bind that same key. CIS-8 also accepts Ethereum, Cosmos and Fetch.ai key types. Web Bot Auth signatures are Ed25519 only, so an agent whose key is an Ethereum (secp256k1) key binds a separate Ed25519 signing key alongside it.
- **Finding agents.** Every agent in a Countersign decision links to its page in the [Concordium Agent Registry app](https://agent-registry.concordium.com). [8004scan](https://8004scan.io) indexes ERC-8004 agents on EVM chains for discovery across chains; CIS-8004 is Concordium's counterpart to ERC-8004, and we haven't confirmed that 8004scan lists Concordium agents, so Countersign doesn't link agents to it individually.

### Agent IDP: an attribute proved by the agent itself

Concordium's Agent IDP (presented at the hackathon's identity workshop) lets an owner delegate one attribute, such as "over 18", to the agent itself, proved with zero knowledge. Countersign today takes that proof once from the owner account's wallet and applies it to all of that owner's agents ([`/prove`](https://countersign-live.vercel.app/prove/northwind), the age check scenario on [Try it](https://countersign-live.vercel.app/try)). We checked on 8 December 2026: Concordium's public Agent Registry MCP lists 45 tools and none of them issues or verifies agent credentials, so there is no public testnet Agent IDP to build against yet. When there is, the `require_attribute` rule will accept either proof: the owner's, as now, or the agent's own credential presented with its signed request. Then an owner can grant an attribute to one agent without granting it to all of them. It is on the [roadmap](https://countersign-live.vercel.app/roadmap) as part of the pilot stage.

### Architecture

```mermaid
flowchart LR
    subgraph Agents
      Ada & Bram & Cleo
      MCP[MCP server]
    end
    AH[agent-host<br/>key directories, Agent Cards, Ada's /quote]
    Store[Northwind store<br/>Hono + @countersign/verify]
    Console[Console<br/>Next.js: dashboard, rules, API, demo]
    Fac[x402 facilitator]
    DB[(Postgres)]
    CC[(Concordium testnet<br/>CIS-8, CIS-8004, Registry MCP)]
    Agents -- signed requests --> Store
    Agents -- signed requests --> AH
    Store -- directory fetch --> AH
    Store --> DB
    Console --> DB
    Store -- lookups --> CC
    Store -- settle --> Fac --> CC
    Console -- anchor chain head --> CC
```

Details, the verification steps and the data model: [docs/architecture.md](docs/architecture.md).

| Path | What it is |
|---|---|
| `packages/core` | Signatures, key directories, Concordium resolution, policy, decisions, reason codes, hash chain |
| `packages/verify` | Middleware for Hono, Express and Next.js; local and remote modes; x402 enforcement |
| `packages/agent` | Agent SDK and the `countersign` CLI: keys, setup, signed fetch, x402 pay with a budget |
| `packages/mcp` | MCP server with one tool, `countersigned_fetch` |
| `packages/db` | Postgres migrations and client |
| `apps/console` | Landing, Try it, Compare, dashboard, API, proofs |
| `apps/store` | Northwind Supply demo store |
| `apps/facilitator` | x402 facilitator for Concordium (sponsored transfers) |
| `apps/agent-host` | Demo agents' key directories, Agent Cards and Ada's paid `/quote` |
| `examples/worker` | Cloudflare Worker reverse proxy in remote mode |
| `examples/agents` | Four runnable example agents |
| `e2e` | Playwright and axe checks against the live deployment (`pnpm e2e`) |

### Measured results

From [`RESULTS.md`](RESULTS.md), measured on 5 December 2026 against the live demo store on testnet with the code at commit `06ea989` (results committed in `7ab9650`). The script is [`apps/console/src/lib/measure.ts`](apps/console/src/lib/measure.ts); anyone with the demo keys can re-run it with `pnpm measure`.

| Measure | Result |
|---|---|
| Impostor requests refused | **30 of 30**: copied badge and key id with a different key, unregistered key, unsigned, replayed, signature moved to another URL, expired; 5 of each |
| Valid agents wrongly refused | **0 of 30** (Ada, Bram and Cleo, 10 requests each) |
| Check time with a warm cache (median / p95) | **11 ms / 14 ms**, server-side |
| First check per agent (cold Concordium lookups) | 1263–1795 ms |
| Pay per request (402 → pay → settle → 200) | settled on testnet, 6.9 s round trip |
| The same payment sent twice | HTTP 402 `payment_invalid`, original receipt returned, no second execution or transfer. Measured 8 December 2026 on the live store (commit `7539423`) with [`e2e/payment.spec.ts`](e2e/payment.spec.ts); payment [`c04ceb53…`](https://ccdexplorer.io/testnet/transaction/c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d). Until 7 December the middleware answered 200 from the first settlement instead (see [RESULTS.md](RESULTS.md)). |
| Payment from a wallet that isn't the agent's | 402 `payer_not_agent_wallet`, nothing settled |
| Price above the agent's per-request cap | refused by the agent before it signed anything |

Rows without a date are from the 5 December run. Misses: none in this run. The same run against a badge-only check (the common approach) let both Ada and the impostor in; try it at [/compare](https://countersign-live.vercel.app/compare).

### Evidence index

Each claim with where it was observed, its result and a link that proves it. The [evidence page](https://countersign-live.vercel.app/evidence) shows the same, read live.

| Claim | Environment | Result | Proof | Date |
|---|---|---|---|---|
| A copied badge is refused, the real agent allowed | live, testnet | Ada 200, copy 403 `bad_signature` | [/compare](https://countersign-live.vercel.app/compare) | every run |
| Ada pays the store | live, testnet | 0.01 test CCD, 402 → paid → 200 | [receipt](https://ccdexplorer.io/testnet/transaction/ff62ad88901b4158873c158603bfad45f43227832893715355a943c79c58b045) · [decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a254a5-9651-7c23-b9f5-3c2e3f5180a3) | 8 Dec 2026 |
| Cleo pays Ada (agent to agent) | live, testnet | 0.02 test CCD, 402 → paid → 200 | [receipt](https://ccdexplorer.io/testnet/transaction/bae0bb5a0237fd6ce68efeb843d447809d7135b8a8db6ff445bae0b64fdf2f6e) · [decision](https://countersign-live.vercel.app/app/sites/ada-quotes/decisions/01a254a5-b478-70d1-81c7-6abbf61f17d1) | 8 Dec 2026 |
| A payment can't pay twice | live store, commit `7539423` | 402 `payment_invalid` on reuse | [payment](https://ccdexplorer.io/testnet/transaction/c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d) · [test](e2e/payment.spec.ts) · in the live record: [paid 200](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25110-f3a4-71f2-b704-12dcd976c011), [reuse 402](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25111-1b6a-732e-be76-73d41a9d696b), [reuse 402](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25111-2511-7bdc-bf06-624039603b47) | 8 Dec 2026 |
| Sponsored fee, read from the chain | testnet | 635 energy; sponsor paid 7.132417–7.138462 test CCD; agent paid 0 | the three receipts above | 8 Dec 2026 |
| Decision record anchored | live, testnet | records #275–#343 | [anchor](https://ccdexplorer.io/testnet/transaction/8ef4634a8eb5293fd0cc5362d9e663a4708a877ea75865c9c31fffa1d2f44f00) · [recompute](https://countersign-live.vercel.app/app/sites/northwind/record?verify=1) | 8 Dec 2026 |
| Age proof (Concordium ID, zero knowledge) | live, testnet, real Browser Wallet | accepted for `4CjZ…Rwvd` | [RESULTS.md](RESULTS.md#owner-page-with-a-real-browser-wallet) | 6 Dec 2026 |
| A rule that needs the proof refuses until it exists | live, testnet | Ada → `/restricted`: 403 `attribute_required` | [decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a254c7-0ede-711b-b9b2-e7bef42356df) | 8 Dec 2026 |
| Impostors refused / valid agents refused / check time | live, testnet, commit `06ea989` | 30/30 · 0/30 · 11 ms median | [RESULTS.md](RESULTS.md) | 5 Dec 2026 |
| Quickstart on plain PostgreSQL 16 | CI (`postgres:16`) and locally | migrate, site create, 403 · 403 · 200 | [ci.yml](.github/workflows/ci.yml) | every push |
| Quickstart run outside the project | Timothy ([winsznx](https://github.com/winsznx))'s Mac, Docker `postgres:16`, commit `d4864c5`; run by an AI assistant (Claude) following the guide as written, so it tests the guide, not a person's reading of it | 403 `unsigned` · 403 `bad_signature`, step 3 (own agent) not tried; 4 guide problems found and fixed | [RESULTS.md](RESULTS.md#outside-quickstart-trial-8-december-2026) | 8 Dec 2026 |
| Sponsor caps hold under parallel settlements | CI, PostgreSQL 16 | never over the cap; duplicates settle once | [reserve.test.ts](apps/facilitator/test/reserve.test.ts) | every push |

Not shown yet: one owner account going from refused, to proof, to allowed. The proof above and the refusal above are each real, but they belong to different accounts.

## Pricing and fees

Operators set the price. Agents pay it. A sponsor pays the network fee. Countersign itself is open source.

| Who | What they pay or set |
|---|---|
| The operator (your API) | Sets a price per request in a charge rule: amount, asset, paths. The price goes to the operator's own Concordium account. Self-hosting Countersign costs nothing; there is no hosted plan yet. |
| The agent | Pays the price from the wallet registered for it on Concordium, within its owner's per-request and per-day budget. Paying from any other account is refused. The agent pays no network fee. |
| The sponsor (the facilitator) | Co-signs each payment and pays its network fee, within a daily fee budget, a per-merchant cap and a per-payer hourly cap, reserved atomically at settlement. On this demo the sponsor is Countersign's own testnet account. |

**Demo prices:** 0.01 test CCD per live stock check on the demo store, 0.02 test CCD per quote from Ada's agent service. They are in test CCD, chosen to make the flow visible, and are not a pricing proposal.

**Measured fee:** each sponsored transfer used 635 energy and cost the sponsor 7.132417–7.138462 test CCD (read from the chain, 8 December 2026), far more than the demo prices. Concordium prices energy in euros and converts it with an on-chain exchange rate, and testnet's rate is not mainnet's, so this says nothing about mainnet cost.

**The cost gate before any production price** (stage 3 of the roadmap):

1. Measure the cost per successful paid request on mainnet, with the launch asset and facilitator.
2. Set a minimum price per request so the sponsor's fee is at most an agreed share of it, or pass the fee on.
3. Cap the sponsor: daily fee budget (`FACILITATOR_MAX_FEES_PER_DAY_MICROCCD`), per-merchant cap (`FACILITATOR_MAX_PER_MERCHANT_DAY`), per-payer cap (`FACILITATOR_MAX_PER_PAYER_HOUR`). These are enforced now, in one database transaction per settlement; `GET /budget` on the facilitator shows the last 24 hours.
4. Stop paid access when the budget is reached, and reconcile any payment whose response was lost against the chain before retrying: the facilitator records the transaction hash at submission and `GET /reconcile` (daily cron) settles the books from the chain.

## The first pilot

**Who:** an operator with one paid inventory or pricing endpoint: a parts supplier's stock API, a price-quote API, a data feed that agents already call and that the operator wants to charge for or limit.

**What it runs:** one endpoint in local mode with the [Hono quickstart](examples/protect-hono/) (Express and Next.js work the same way), one rule (verified owners pay per request; everything else keeps today's behaviour), 30 days on testnet, with the rollback rehearsed before day one.

**What 30 days measure:** time from clone to the first verified request on their endpoint (target under 30 minutes); the share of agent traffic that arrives signed and verifies; valid agents refused for anything other than their own rule (target none); payment success rate (target 99% or more) and sponsor cost per paid request; check time p95 with a warm cache (target 25 ms or less); every place their developer got stuck.

**Interested?** [Open a pilot enquiry](https://github.com/TheWeirdDee/countersign/issues/new?title=Pilot%20enquiry) on GitHub. Please don't include keys or private data.

## Limits and roadmap

### Limits

- Testnet only. No mainnet keys or real funds are used. Every component reads its network from one switch, `CONCORDIUM_NETWORK` (testnet by default). Any other network must be given in full (registry contracts, key namespace, x402 network); there are no built-in mainnet values, so a missing one stops the process instead of falling back to testnet. The owner wallet pages take the network from the same configuration; neither has been dry-run on mainnet yet.
- Testnet identities are test identities. Anyone can get one, so a testnet owner check proves less than a mainnet one would.
- Revocation (an unbound key, a deregistered agent) is seen within the cache TTL: 60 seconds by default. A site that opts into `allow_cached` can keep using a cached result for up to 10 minutes while the registry is unreachable.
- A block covers one owner account. One Concordium identity can open several accounts, so a blocked owner can come back with another account and new agents. Countersign doesn't link accounts of the same identity; doing that would need identity disclosure, which Concordium reserves for legal process.
- The Web Bot Auth draft may change. Countersign follows draft-ietf-webbotauth-httpsig-protocol-01.
- The owner age proof (18 or older) was tested end to end with a real Browser Wallet identity on 6 December 2026 (accepted, see [RESULTS.md](RESULTS.md)). Anyone with a testnet identity can try it at [/prove/northwind](https://countersign-live.vercel.app/prove/northwind); the proof is recorded for the account that made it.
- The owner page was tested with a real Browser Wallet on 6 December 2026: sign-in, binding a new key (CIS-8) and registering it (CIS-8004, agent #1808). Publishing and pinning the Agent Card from the browser (steps 5 and 6) need a host you control and were not tested that way; the CLI path for them was used for Ada, Bram and Cleo.
- The live demo settles in test CCD. We did not demonstrate a live stablecoin payment. The x402 package supports protocol-level tokens such as USDR and EURR, but we had no testnet balance of them ([ADR 0004](docs/decisions/0004-asset.md)).
- Sites are onboarded by the operator with `pnpm site`; there is no self-serve site sign-up yet.
- The code has not had an external security review.

### Roadmap

Four gated stages, each with exit criteria (the pilot and the cost gate are above): live testnet (done), a 30-day private testnet pilot with one API operator, a capped mainnet canary, then controlled expansion. See the [roadmap page](https://countersign-live.vercel.app/roadmap). The configuration changes for mainnet, the first pilot and the rollback plan are in [docs/path-to-mainnet.md](docs/path-to-mainnet.md).

## Resources

- **Video (2 minutes 25 seconds):** https://youtu.be/4sFMc0rm7yk
- **Guide:** [countersign-live.vercel.app/guide](https://countersign-live.vercel.app/guide)
- **Docs:** [countersign-live.vercel.app/docs](https://countersign-live.vercel.app/docs)

### All links

Everything deployed, every API, every on-chain receipt and the main code. The same list is on the docs page under [Resources](https://countersign-live.vercel.app/docs#resources).

**Live demo (Concordium testnet)**

- [Home](https://countersign-live.vercel.app)
- [Compare: Ada vs the impostor](https://countersign-live.vercel.app/compare)
- [Evidence: every claim with its proof](https://countersign-live.vercel.app/evidence)
- [Try it: live scenarios](https://countersign-live.vercel.app/try)
- [Docs](https://countersign-live.vercel.app/docs)
- [Guide: end to end](https://countersign-live.vercel.app/guide)
- [Roadmap: rollout stages and exit criteria](https://countersign-live.vercel.app/roadmap)
- [Prove your age (any testnet account)](https://countersign-live.vercel.app/prove/northwind)
- [Your agents (Browser Wallet sign-in)](https://countersign-live.vercel.app/app/owner)
- [Set up your agent](https://countersign-live.vercel.app/app/agents)
- [Age proof (owner of Ada and Bram)](https://countersign-live.vercel.app/prove/northwind?owner=3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he)

**Demo console (read-only, Northwind store)**

- [Overview](https://countersign-live.vercel.app/app/sites/northwind/overview)
- [Traffic](https://countersign-live.vercel.app/app/sites/northwind/traffic)
- [Payments](https://countersign-live.vercel.app/app/sites/northwind/payments)
- [Owners](https://countersign-live.vercel.app/app/sites/northwind/owners)
- [Blocked owners](https://countersign-live.vercel.app/app/sites/northwind/bans)
- [Rules](https://countersign-live.vercel.app/app/sites/northwind/rules)
- [Record (hash chain and anchors)](https://countersign-live.vercel.app/app/sites/northwind/record)
- [Settings](https://countersign-live.vercel.app/app/sites/northwind/settings)
- [Ada's quote service console](https://countersign-live.vercel.app/app/sites/ada-quotes/traffic)

**Demo store and agents**

- [Northwind store](https://northwind-countersign.vercel.app)
- [Store: agent API](https://northwind-countersign.vercel.app/agents)
- [Store health](https://northwind-countersign.vercel.app/health)
- [Ada: key directory](https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory)
- [Ada: Agent Card](https://ada-countersign.vercel.app/.well-known/agent-card.json)
- [Bram: Agent Card](https://bram-countersign.vercel.app/.well-known/agent-card.json)
- [Cleo: Agent Card](https://cleo-countersign.vercel.app/.well-known/agent-card.json)
- [x402 facilitator](https://pay-countersign.vercel.app)
- [Facilitator: supported schemes](https://pay-countersign.vercel.app/supported)

**APIs**

- [Console health](https://countersign-live.vercel.app/api/health)
- [POST /api/v1/verify (remote mode, site API key)](https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/app/api/v1/verify/route.ts)
- [POST /api/v1/agent-check (check an agent's directory)](https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/app/api/v1/agent-check/route.ts)
- [/api/v1/proofs/challenge and /verify (owner age proof)](https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/api/v1/proofs)
- [/api/v1/sites/{site}/decisions, incidents, anchor](https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/api/v1/sites/%5Bsite%5D)

**On Concordium (CCDExplorer, testnet)**

- [Ada's key binding (CIS-8)](https://ccdexplorer.io/testnet/transaction/dfbe7d914327027449ca5c5cbeede02c7aad4bb1f19c2d482c1ef0f03308774a)
- [Ada's registration (CIS-8004)](https://ccdexplorer.io/testnet/transaction/1e86a04998f7bbc4cd0948cf23029588c2da69762967c43e1eb4df24dee9e3f2)
- [Ada pays for live stock (0.01 CCD)](https://ccdexplorer.io/testnet/transaction/b5f955552dee9ceb9bb50297303aa0ccd9185e6fa62aa6cf0de2be1dd785e869)
- [Cleo pays Ada for a quote (0.02 CCD)](https://ccdexplorer.io/testnet/transaction/752f88f03782035abce347120a653bef2b3d63c547c03734b428e11f977cc269)
- [Payment made from MCP Inspector](https://ccdexplorer.io/testnet/transaction/0cd2498029f3e1040997a750c7121628e08ccf1fcec48b69bf99fc02d275fe68)
- [Decision-record anchor, records 1–106](https://ccdexplorer.io/testnet/transaction/d8607d8f0e860114df020f7ca0a7c8e184ca1f46436948f7cef5600a8baa1f84)
- [Ada's card hash re-pinned (skills added)](https://ccdexplorer.io/testnet/transaction/c6d7a46693bf6cad022572e9f6123832c7703307c575a75cf44484438b0f74f4)
- [Owner A account](https://ccdexplorer.io/testnet/account/3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he)

**Code**

- [Verification pipeline](https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/pipeline.ts)
- [Reason codes](https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/reasons.ts)
- [Registry readers: MCP](https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/registry/mcp.ts)
- [Registry readers: gRPC fallback](https://github.com/TheWeirdDee/countersign/blob/main/packages/verify/src/grpc-registry.ts)
- [Middleware (Hono, Express, Next.js, remote)](https://github.com/TheWeirdDee/countersign/tree/main/packages/verify/src)
- [SSRF-safe fetcher](https://github.com/TheWeirdDee/countersign/blob/main/packages/verify/src/node-fetch.ts)
- [Agent SDK and CLI](https://github.com/TheWeirdDee/countersign/tree/main/packages/agent/src)
- [MCP server](https://github.com/TheWeirdDee/countersign/blob/main/packages/mcp/src/server.ts)
- [Owner area (wallet sign-in, wizard)](https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/app/owner)
- [Owner age proof](https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/lib/proofs.ts)
- [pnpm site (sites and API keys)](https://github.com/TheWeirdDee/countersign/blob/main/apps/console/scripts/site.ts)
- [Demo store](https://github.com/TheWeirdDee/countersign/blob/main/apps/store/src/app.tsx)
- [x402 facilitator](https://github.com/TheWeirdDee/countersign/blob/main/apps/facilitator/src/app.ts)
- [Database migrations](https://github.com/TheWeirdDee/countersign/tree/main/packages/db/migrations)

**Examples, docs and evidence**

- [Protect one endpoint (Hono)](https://github.com/TheWeirdDee/countersign/tree/main/examples/protect-hono)
- [Example agents](https://github.com/TheWeirdDee/countersign/tree/main/examples/agents)
- [Cloudflare Worker](https://github.com/TheWeirdDee/countersign/tree/main/examples/worker)
- [Site quickstart](https://github.com/TheWeirdDee/countersign/blob/main/docs/quickstart-site.md)
- [Agent quickstart](https://github.com/TheWeirdDee/countersign/blob/main/docs/quickstart-agent.md)
- [Architecture](https://github.com/TheWeirdDee/countersign/blob/main/docs/architecture.md)
- [Reason codes reference](https://github.com/TheWeirdDee/countersign/blob/main/docs/reference/reason-codes.md)
- [MCP reference and Inspector run](https://github.com/TheWeirdDee/countersign/blob/main/docs/reference/mcp.md)
- [Decision records (ADRs)](https://github.com/TheWeirdDee/countersign/tree/main/docs/decisions)
- [Path to mainnet](https://github.com/TheWeirdDee/countersign/blob/main/docs/path-to-mainnet.md)
- [Measured results](https://github.com/TheWeirdDee/countersign/blob/main/RESULTS.md)
- [Security policy](https://github.com/TheWeirdDee/countersign/blob/main/SECURITY.md)

**Build and quality**

- [CI and deploy](https://github.com/TheWeirdDee/countersign/actions/workflows/ci.yml)
- [Live end-to-end and accessibility tests](https://github.com/TheWeirdDee/countersign/actions/workflows/e2e.yml)
- [CodeQL](https://github.com/TheWeirdDee/countersign/actions/workflows/codeql.yml)
- [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/TheWeirdDee/countersign)
- [Browser tests](https://github.com/TheWeirdDee/countersign/tree/main/e2e)

## Licence and security

Apache-2.0, see [LICENSE](LICENSE). To report a vulnerability, see [SECURITY.md](SECURITY.md). Contributions: [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

### Payment retries and record verification

A signed payment authorizes one execution. Sending that payment again returns HTTP 402 `payment_invalid` with the original settlement receipt in `payment-response`; it never runs the protected handler again. Check the original operation before paying again after an uncertain response. If the first attempt's outcome was unknown (the response was lost, or settlement was still in progress), send the same request with the same signed payment again: once the transfer is final on chain, that retry gets the original receipt and the one execution it paid for, never a second transfer. Applications that need transparent retries should persist and return the original operation result through their own idempotency mechanism.

The Record page verifies the retained sequence and stored head, then reads the latest anchor transaction from Concordium, checks its sender against the configured `ANCHOR_ACCOUNT`, and compares its finalized RegisterData payload with the retained chain. It explicitly reports internal consistency only when no anchor is available or the node cannot be reached. Retention limits the range that can be checked.

`/app/agents/new` is a stable entry point that redirects to the wallet sign-in and setup flow at `/app/owner`.

Run the database concurrency regression with `COUNTERSIGN_DB_TEST=1` and `DATABASE_URL` set, using `pnpm exec vitest run packages/verify/test/rate-concurrency.test.ts`. It creates and removes a uniquely named disposable table without touching application buckets.

The optional paid browser regression is `E2E_TESTNET_PAYMENTS=1 pnpm exec playwright test e2e/payment.spec.ts` (set the environment variable using your shell). It uses the local `.countersign/agents/ada.jwk` and `.countersign/wallets/owner-a.json` fixtures, spends 0.01 test CCD, and asserts that the original payment cannot authorize a second stock check, including a different SKU. Point `E2E_STORE_URL` at the updated store under test.

`E2E_AUTHENTICATED=1 pnpm exec playwright test e2e/authenticated.spec.ts` exercises real testnet account-signature login, browser key export, owner logout, and operator login/logout using the local `.countersign` fixtures. It does not register an agent or submit an on-chain transaction.
