# Reason codes

Every refusal Countersign sends is `application/problem+json` (RFC 9457) with these members:

| Member | Meaning |
|---|---|
| `type` | A link to the reason's section below |
| `title`, `detail` | Human-readable copy (exact strings below; `{placeholders}` are filled per request) |
| `status` | The HTTP status |
| `reason` | The stable machine-readable code |
| `decision` | The decision id, for support and the site's record |

Responses also carry `Countersign-Result: outcome="…", action="…", reason="…", decision="…"` (plus `owner` and `agent` once known).
Agents should branch on `reason`, never on the copy.

Outcomes: **verified** (every check passed), **invalid** (a check failed), **unverified** (no signature, or the check couldn't complete: `unsigned`, `registry_unavailable`, `directory_unreachable`).

### unsigned

**Signed request required** · HTTP 403

> This page only accepts signed agent requests. Sign with Web Bot Auth and register your agent with Concordium.

### malformed_signature

**Signature headers malformed** · HTTP 403

> The Signature, Signature-Input or Signature-Agent header could not be parsed.

### unsupported_alg

**Signature algorithm not accepted** · HTTP 403

> This site accepts ed25519 signatures only.

### tag_mismatch

**Wrong signature tag** · HTTP 403

> The signature's tag must be "web-bot-auth".

### missing_component

**Signature doesn't cover the request** · HTTP 403

> The signature must cover @authority, @method, @path and signature-agent.

### signature_agent_invalid

**Signature-Agent not usable** · HTTP 403

> Signature-Agent must be an https URL in dictionary form, keyed to the signature label.

### expired

**Signature expired** · HTTP 403

> The signature's expires time has passed. Sign again.

### not_yet_valid

**Signature from the future** · HTTP 403

> The signature's created time is ahead of this server's clock by more than 5 seconds.

### validity_too_long

**Signature valid for too long** · HTTP 403

> This site accepts signatures valid for at most {max} seconds.

### nonce_missing

**Nonce required** · HTTP 403

> Include a nonce so this request can't be replayed.

### replayed

**Request already seen** · HTTP 429

> This signature and nonce were already used. Sign a fresh request.

### directory_unreachable

**Key directory unreachable** · HTTP 403

> We couldn't fetch your key directory at {url}.

### directory_invalid

**Key directory invalid** · HTTP 403

> Your key directory isn't a valid JWK Set served as application/http-message-signatures-directory+json.

### directory_signature_invalid

**Key directory signature invalid** · HTTP 403

> Your key directory response must be signed (tag "http-message-signatures-directory") with a valid Content-Digest.

### key_not_in_directory

**Key not in directory** · HTTP 403

> The keyid in the signature isn't in your published key directory.

### bad_signature

**Signature doesn't verify** · HTTP 403

> The signature does not match this request.

### unbound_key

**Key not linked to a verified owner** · HTTP 403

> This key isn't bound to any Concordium account. Bind it with CIS-8 in Countersign's agent setup.

### no_agent

**No registered agent for this key** · HTTP 403

> No Concordium Agent Registry entry references this key.

### owner_mismatch

**Agent changed hands** · HTTP 403

> The agent's current owner isn't the account that bound this key. The owner must re-bind the key.

### agent_revoked

**Agent revoked** · HTTP 403

> This agent's registry entry is revoked.

### card_unreachable

**Agent Card unreachable** · HTTP 403

> We couldn't fetch the Agent Card at the agent's registered URL.

### card_mismatch

**Agent Card changed** · HTTP 403

> The Agent Card's SHA-256 doesn't match the hash anchored on Concordium.

### card_signature_agent_mismatch

**Agent Card doesn't name this key directory** · HTTP 403

> The Agent Card must list this Signature-Agent URL as its "web-bot-auth" service.

### badge_invalid

**Badge not valid** · HTTP 403

> The Verified by Concordium badge check failed for this agent.

### registry_unavailable

**Couldn't reach Concordium** · HTTP 503

> Concordium testnet didn't answer in time. Try again shortly.

### owner_banned

**Owner blocked** · HTTP 403

> This site has blocked the owner of this agent, and all their agents. Reason: {reason}.

### rate_limited

**Too many requests from this owner** · HTTP 429

> Limit {limit} per minute across all of this owner's agents. Retry after {retry_after} s.

### payment_required

**Payment required** · HTTP 402

> This endpoint costs {amount} {asset} per request, paid with x402 on Concordium.

### payment_invalid

**Payment not accepted** · HTTP 402

> The payment didn't match the requirements: {why}.

### payment_failed

**Payment didn't settle** · HTTP 402

> The payment couldn't be settled on Concordium: {why}.

### payer_not_agent_wallet

**Payment from the wrong account** · HTTP 402

> The payment must come from this agent's registered agentWallet, {wallet_short}.

### attribute_required

**Owner proof needed** · HTTP 403

> This page needs the agent's owner to prove: {attribute}. The owner can do this once at {proof_url}.

### rule_blocked

**Blocked by site rule** · HTTP 403

> This site's rule "{rule_name}" blocks this request.

_Generated from `packages/core/src/reasons.ts` by `scripts/gen-reason-codes.ts`._
