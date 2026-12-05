# ADR 0001: Web Bot Auth for agent request signing

Status: accepted, 4 December 2026

## Context

Countersign needs to know which key sent each agent request, so it can then look up who answers for that key on Concordium. The options were:

- a custom token scheme;
- bearer tokens, such as API keys or JWTs;
- HTTP Message Signatures as profiled by the IETF Web Bot Auth work.

Cloudflare's verified-bots programme and other bot-management vendors already verify Web Bot Auth.

## Decision

Use Web Bot Auth, following `draft-ietf-webbotauth-httpsig-protocol-01`:

- RFC 9421 signatures with Ed25519 and tag `web-bot-auth`;
- `@authority` and `signature-agent` are required components;
- validity of at most 300 seconds, and a nonce on each request.

The `Signature-Agent` header value is the agent's JWKS key-directory URL, which is fetched as-is (draft-01). The directory response must carry its own signature from a key in the directory. The verifier fetches directories with SSRF guards, and keeps negative cache entries for no more than 5 minutes; Countersign uses 30 seconds.

The nonce is consumed only after the cryptographic check passes. This differs from the step order in our first design: otherwise forged requests could burn the nonces of real ones.

## Consequences

- Any agent that already signs for Cloudflare can work with Countersign once its key is bound on Concordium.
- Interoperability is tested against Cloudflare's `web-bot-auth` package ([`packages/core/test/signing.test.ts`](../../packages/core/test/signing.test.ts)).
- Bodies are bound with `Content-Digest`. Middleware must therefore see the exact body bytes (Express needs `express.raw()`).
- The draft may change, and the verifier will need updating to follow it.
