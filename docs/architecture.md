# Architecture

Countersign has three parts:

- a verifier library (`packages/core`, wrapped by `packages/verify`) that runs inside the site or in front of it;
- the Concordium Agent Registry, which says who answers for a key;
- a console (`apps/console`) where site operators set rules and read decisions.

The demo adds a store (`apps/store`), an x402 facilitator (`apps/facilitator`) and a host for the demo agents (`apps/agent-host`). Everything is deployed on Vercel, with Postgres on Neon, against Concordium testnet.

## Components

```mermaid
flowchart TB
    subgraph Agent side
      SDK["@countersign/agent<br/>keys, signed fetch, x402 pay + budget, CLI"]
      MCP["@countersign/mcp<br/>countersigned_fetch"]
      AH["agent-host<br/>/.well-known/http-message-signatures-directory<br/>/.well-known/agent-card.json, /quote"]
    end
    subgraph Site side
      MW["@countersign/verify<br/>Hono, Express, Next.js, remote"]
      CORE["@countersign/core<br/>signature, directory, resolve, policy, decision, chain"]
      W["Cloudflare Worker (remote mode)"]
    end
    CON["Console<br/>rules, traffic, owners, bans, payments, record, API"]
    FAC["x402 facilitator<br/>verify + settle, sponsored transfers"]
    PG[("Postgres<br/>decisions, rules, bans, payments, anchors")]
    REG[("Concordium testnet<br/>CIS-8 &lt;12801,0&gt;, CIS-8004 &lt;12802,0&gt;<br/>Agent Registry MCP, gRPC")]
    SDK --> MW
    MCP --> SDK
    MW --> CORE
    W -- POST /api/v1/verify --> CON
    CON --> CORE
    CORE -- directory --> AH
    CORE -- owner_of_key, agent_by_external_reference, check_badge --> REG
    MW --> PG
    CON --> PG
    MW -- settle --> FAC --> REG
    CON -- RegisterData anchor --> REG
```

## Verifying one request

`verifyRequest()` in [`packages/core/src/pipeline.ts`](../packages/core/src/pipeline.ts) runs these checks in order. The first failure stops it with a [reason code](reference/reason-codes.md).

1. **Signature present and well-formed.** `Signature`, `Signature-Input` (tag `web-bot-auth`, alg `ed25519`, required components `@authority` and `signature-agent`) and `Signature-Agent`. Validity is at most 300 seconds, with 5 seconds of clock skew allowed.
2. **Key directory.** The `Signature-Agent` value is the JWKS directory URL (draft-01). The directory is fetched with SSRF guards: https only, no private addresses, a size limit and a timeout. Its own response signature is verified, then the `keyid` thumbprint is looked up in it.
3. **Signature.** RFC 9421 signature base, Ed25519 verify. If the request has a body, `Content-Digest` must match it. The nonce is consumed only after the cryptographic check passes, so forged requests can't burn real nonces.
4. **Key bound (CIS-8).** `owner_of_key` for the key in namespace `solana:testnet` gives the owner account. The binding must be `Active`.
5. **Agent registered (CIS-8004).** `agent_by_external_reference` gives the agent token, its card URI and hash, and its payment wallet.
6. **Owner matches.** The agent token's owner must be the account the key is bound to.
7. **Agent Card.** The card at the registered URI must hash to the on-chain value, and its `web-bot-auth` endpoint must be the `Signature-Agent` URL.
8. **Badge.** `check_badge` must report the badge valid.

Registry reads go to the Agent Registry MCP server first and fall back to direct gRPC contract calls ([`packages/verify/src/grpc-registry.ts`](../packages/verify/src/grpc-registry.ts)) when it is unreachable. Positive results are cached for 60 seconds, and negative ones for 30. If the registry is unreachable the default is to fail closed (`registry_unavailable`). A site can opt into `allow_cached`, which keeps using a cached result for up to 10 minutes.

Then **policy** ([`packages/core/src/policy.ts`](../packages/core/src/policy.ts)) runs:

- An owner ban comes first.
- Then rules are tried in order. Each matches on method, path glob, outcome, owner and agent. The first match decides: allow, block, rate-limit per owner, charge with x402, or require an owner attribute proof.
- With no match, verified owners are allowed, unsigned traffic follows the site default, and everything else is refused.

## Decisions and the record

Every request produces a decision. It holds the outcome, the reason, each check with its source and time, the owner, the agent, the rule that matched and a plain-words sentence. Decisions are appended to a per-site hash chain: `hash = sha256(prev_hash ‖ JCS(decision))`.

- **Anchoring.** A daily cron, or the Anchor button in the console, writes the chain head to Concordium with a `RegisterData` transaction from the anchor account.
- **Verify chain.** This recomputes every hash and compares the heads with the anchors.
- **Incident export.** An operator can download one owner account's decisions as a JSON file (`GET /api/v1/sites/<site>/incidents?owner=<account>`, also the *Export incident file* button on the owner page). The file carries each decision with its record hash and the SHA-256 of the whole file, so it can be checked against the site's hash chain and its anchors. There is no printable HTML version.

Code: [`packages/core/src/chain.ts`](../packages/core/src/chain.ts) and [`apps/console/src/lib/record.ts`](../apps/console/src/lib/record.ts).

## Payments (x402)

A `charge` rule answers `402` with an x402 v2 `PAYMENT-REQUIRED` header: scheme `exact`, network `ccd:4221332d34e1694168c2a0c0b3fd0f27` (testnet), asset CCD, and the site's `payTo`. With `requireAgentWallet`, the payer must be the agent's registered wallet.

1. The agent SDK checks the price against its per-request and per-day budget.
2. It signs a transfer with the agent wallet and retries the request with the payment.
3. The verifier sends the payment to the facilitator. The facilitator checks it, submits it as a sponsored transaction (the sponsor pays the fee) and waits for finalisation.
4. Payments are single-use on the signed-transaction payload hash. Reuse returns HTTP 402 `payment_invalid` with the original settlement receipt and never re-enters the protected handler. Applications that require transparent retries must cache their original operation result.

Code: [`packages/verify/src/enforce.ts`](../packages/verify/src/enforce.ts), [`packages/verify/src/facilitator.ts`](../packages/verify/src/facilitator.ts), [`apps/facilitator/src/app.ts`](../apps/facilitator/src/app.ts) and [`packages/agent/src/pay.ts`](../packages/agent/src/pay.ts).

## Owner attribute proofs

A `require_attribute` rule refuses with `attribute_required` and a link to `/prove/{site}`. There the owner uses the Concordium Browser Wallet to answer a challenge with a zero-knowledge proof of minimum age from their identity credential. The console checks four things:

- the proof itself;
- that the credential is active;
- the challenge and the statement;
- that the credential belongs to the owner account the site saw.

It then stores an attestation for 30 days. Code: [`apps/console/src/lib/proofs.ts`](../apps/console/src/lib/proofs.ts). See [ADR 0003](decisions/0003-attribute-proofs.md).

## Remote mode

Sites without a database send each request's method, URL, headers and body to `POST /api/v1/verify` with a site API key. The console runs the same pipeline and answers `pass` (with headers to add) or `respond` (with the response to send). [`examples/worker`](../examples/worker/) uses this from Cloudflare Workers.

## Data model

The Postgres schema is in [`packages/db/migrations/`](../packages/db/migrations/). Its main tables:

- `sites`, `rules` and `bans`;
- `decisions`, the hash chain;
- `payments` and `facilitator_settlements`;
- `anchors` and `incidents`;
- `nonces` and `rate_buckets`;
- `proof_challenges` and `owner_attestations`;
- `users`, `sessions` and `site_api_keys`.

Request IPs are stored only as salted hashes.
