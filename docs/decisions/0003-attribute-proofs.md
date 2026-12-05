# ADR 0003: Owner attribute proofs with Concordium verifiable presentations

Status: accepted, 5 December 2026. Implemented; not yet tested end to end with a Browser Wallet identity.

## Context

Some sites must restrict content by a property of the person behind the agent, such as being 18 or older. The agent can't prove that itself. The owner can, from their Concordium identity, without revealing their date of birth.

## Decision

A rule `{ type: "require_attribute", attribute: "ageOver18" }` refuses agents whose owner has no current attestation. The refusal is `attribute_required`, and it links to `/prove/{site}?owner=…&attribute=…` on the console.

On that page the owner connects the Concordium Browser Wallet and answers a challenge. The challenge is 32 random bytes, used once and valid for 10 minutes, built with `Web3StatementBuilder.addForIdentityCredentials(allTestnetIdps, b => b.addMinimumAge(18))`.

The console ([`apps/console/src/lib/proofs.ts`](../../apps/console/src/lib/proofs.ts)) accepts the presentation only if all of these hold:

1. it verifies cryptographically against the chain's global context and the credentials' public data;
2. every credential used is active;
3. it answers this challenge;
4. it proves exactly the statement that was asked;
5. the proving credential is one of the owner account's own credentials, read with `getAccountInfo`.

On success, the console stores an attestation for (site, owner, attribute) for 30 days, with the presentation's SHA-256.

## Consequences

- Sites learn only "18 or older: yes", never the date of birth.
- Check 5 binds the proof to the owner the verifier traced from the agent's key, so one person can't prove for another person's agents.
- The attestation is stored by the site, not on-chain. Moving it between sites would need a shared attestation registry, which is out of scope.
- This hasn't been run with a real testnet identity yet. Before relying on it, test it end to end with a Browser Wallet testnet identity.
