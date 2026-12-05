# Security policy

Countersign is a hackathon project running on Concordium **testnet**. It has not had an external security review. Don't use it to protect anything of value yet.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: on this repository, open **Security → Report a vulnerability**. Don't open a public issue for a vulnerability.

Include what you found, how to reproduce it, and what an attacker could do with it. We aim to acknowledge reports within 3 days.

These areas matter most:

- **Signature verification.** Anything that lets a request pass as an agent it isn't: replay, signature reuse, component confusion, directory spoofing.
- **Concordium resolution.** Anything that makes the verifier accept a key, agent or owner that the registry doesn't support.
- **Payments.** Settling without paying, paying twice, paying from a wallet other than the agent's, or getting round the agent's budget.
- **The decision record.** Changing records without the hash chain or the anchors showing it.
- **The console.** Authentication, CSRF, access across sites, and the remote verify API.
- **Fetching.** Server-side request forgery through key directory or Agent Card URLs.

## Scope

In scope: the code in this repository and the demo deployments it describes:

- countersign-live.vercel.app
- northwind-countersign.vercel.app
- pay-countersign.vercel.app
- the demo agent hosts

Out of scope:

- Concordium itself;
- third-party services (Vercel, Neon, Groq, the hosted Agent Registry MCP);
- denial of service by volume;
- the facts that the demo uses testnet identities and that demo data is public.

## Handling secrets

- Never commit private keys, wallet exports, API keys or database URLs.
- `.gitignore` excludes `.env*` (except `.env.example`), `.countersign/`, `*.jwk`, `*.key`, `*.pem` and wallet exports.
- Deployed secrets live in the hosting provider's secret store.
- If you find a secret in this repository's history, report it as above.
