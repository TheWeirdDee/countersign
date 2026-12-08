# Results

Measured 2026-12-05T09:11:57.027Z against the live demo store (https://northwind-countersign.vercel.app) on Concordium testnet with `apps/console/scripts/measure.ts`. Every number below comes from real signed requests; the script is in the repository and can be re-run.

| Measure | Result |
|---|---|
| Impostor requests refused | **30 of 30** |
| Valid agents wrongly refused | **0 of 30** (Ada, Bram, Cleo × 10) |
| Check time, warm cache (server-side, median / p95) | **11 ms / 14 ms** |
| First check per agent (cold resolution on Concordium) | 1795, 1333, 1263 ms |

## Impostor attempts

| Attempt | Refused | Reason codes |
|---|---|---|
| Copies Ada's badge, directory URL and key id; signs with its own key | 5/5 | `bad_signature` |
| Signs with its own, unregistered key and directory; presents Ada's badge | 5/5 | `unbound_key` |
| Presents Ada's badge with no signature | 5/5 | `unsigned` |
| Replays a request Ada really signed | 5/5 | `replayed` |
| Reuses Ada's signature on a different URL | 5/5 | `bad_signature` |
| Sends an expired signature of Ada's | 5/5 | `expired` |

## Payments (x402 on Concordium testnet)

| Path | Result |
|---|---|
| Pay per request (402 → pay → settle → 200) | HTTP 200, [transaction](https://ccdexplorer.io/testnet/transaction/b5f955552dee9ceb9bb50297303aa0ccd9185e6fa62aa6cf0de2be1dd785e869), 6938 ms round trip |
| Same payment sent twice | HTTP 200; served from the first settlement, no second transfer. **Superseded:** this was the behaviour on 5 December. Since commit `7a0e3cb` (7 December) a reused payment gets HTTP 402 `payment_invalid`; see the 8 December results below. |
| Payment from an account other than the agent's registered wallet | HTTP 402 `payer_not_agent_wallet`, nothing settled |
| Price above the agent's per-request cap | refused by the agent before any payment was signed (price 0.01 CCD exceeds maxPerRequest 0.001) |

Check time is Countersign's own processing time recorded in each decision (signature, key directory, Concordium lookups from cache, policy, hash-chain append), not network round trip.

## Onboarding trial: protect one endpoint from a clean clone

6 December 2026, commit `c88d493`. A Claude agent with no knowledge of the project, not a human developer, followed only the README's "Start here" and [`examples/protect-hono`](examples/protect-hono/README.md) in a fresh clone on Windows (Git Bash, Node 24), with its own Postgres URL.

| Measure | Result |
|---|---|
| Reached the documented `pnpm check` output | yes, first try, line for line |
| Clone to first refused request | about 1.5 minutes (install 26 s, migrate 5 s, first check 11 s) |
| Commands that failed | none |
| Friction points reported | 12, all wording, ordering or missing hints |

The main ones: how to use a site slug other than `my-api` was only in the troubleshooting table; the run block mixed setup with two terminals; `pnpm migrate` printed nothing; port 8787 is also `wrangler dev`'s default; the multi-line env example was bash-only. All were fixed in the following commit. A trial with a human developer outside the project is still to do; it's the first step of the pilot in [path-to-mainnet.md](docs/path-to-mainnet.md).

## Owner page with a real Browser Wallet

6 December 2026, by the project owner in Chrome with the Concordium Browser Wallet on testnet.

| Step | Result |
|---|---|
| Sign in by signing a message | worked |
| Create an agent key in the browser | worked (key downloaded as a JWK file) |
| Bind the key to the account (CIS-8) | worked after two fixes found in this run (below) |
| Register the agent (CIS-8004) | worked: agent #1808, token `JyP9UBwdd1LrVUuFYZzJd`, owner `4CjZ…Rwvd`, status Active, checked with `agent_of` |
| Publish and pin the Agent Card (steps 5–6) | not done: needs a host the owner controls |
| Prove 18 or older for the Northwind demo store (Concordium ID zero-knowledge proof) | accepted for `4CjZ…Rwvd`, recorded until 5 January 2027. A first attempt that named an account not connected to the site was refused with an explanation, as designed |

Problems this run found, all fixed the same day: the page gave no visible feedback after a button press; the wallet's "Another prompt is already open" and "Site is not whitelisted" errors were shown raw; the page didn't reconnect the wallet before sending a transaction, so a sign-in that outlived the wallet's connection failed; disabled buttons didn't say why; the age-proof check compared the statement as raw JSON and refused a valid proof (now checked by meaning). After this run the proof page was opened to any testnet account: it no longer needs an owner address in the link and proves for the account selected in the wallet.

## 8 December 2026: single-use payments, fees, PostgreSQL, sponsor caps

Live store at commit `7539423`, Concordium testnet, unless noted.

| Check | Result |
|---|---|
| A fresh payment for a stock check ([`e2e/payment.spec.ts`](e2e/payment.spec.ts), opt-in) | HTTP 200, payment [`c04ceb53…`](https://ccdexplorer.io/testnet/transaction/c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d) |
| The same signed payment again, same item (NW-1001) | HTTP 402 `payment_invalid`, nothing executed or transferred |
| The same signed payment again, another item (NW-1002) | HTTP 402 `payment_invalid`, nothing executed or transferred |
| Network fee of a sponsored transfer, read with `getBlockItemStatus` | 635 energy; sponsor paid 7.138462 test CCD ([`c04ceb53…`](https://ccdexplorer.io/testnet/transaction/c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d), [`bae0bb5a…`](https://ccdexplorer.io/testnet/transaction/bae0bb5a0237fd6ce68efeb843d447809d7135b8a8db6ff445bae0b64fdf2f6e)) and 7.132417 test CCD ([`ff62ad88…`](https://ccdexplorer.io/testnet/transaction/ff62ad88901b4158873c158603bfad45f43227832893715355a943c79c58b045)); the paying agent paid 0 |
| Age rule before a proof exists: Ada → `/restricted` | HTTP 403 `attribute_required` with the proof link ([decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a254c7-0ede-711b-b9b2-e7bef42356df)) |

The fee is a testnet observation. Concordium prices energy in euros and converts it with an on-chain exchange rate that differs between testnet and mainnet, so it is not a mainnet cost estimate; measuring that is the first item of the cost gate in the README.

Code changes measured the same day, not on the live site (local PostgreSQL 16.16 built with UTF8, Windows):

| Check | Result |
|---|---|
| Quickstart on plain PostgreSQL 16 (`pnpm migrate`, `pnpm site create`, `examples/protect-hono`) | 2 then 4 migrations applied; `pnpm check`: 403 `unsigned`, 403 `bad_signature`, 200 for Ada (owner `3i86…s6he`). Now repeated by CI against `postgres:16` on every push |
| `pnpm migrate` against a WIN1252 database | stops with "Countersign needs UTF8" before applying anything (the first decision would otherwise fail on a non-Latin character) |
| 20 parallel settlements against a merchant cap of 5 | exactly 5 reserved, 15 refused |
| 8 parallel settlements of one signed transaction | 1 reserved, 7 duplicates |
| 10 parallel settlements from one payer against an hourly cap of 3 | exactly 3 reserved |
| A reservation never submitted, older than 10 minutes | released by reconciliation, marked failed |
| 20 parallel demo-agent payments of 0.01 against a 0.05 daily cap | exactly 5 reserved |
| Unit tests | 79 of 79 passed with `COUNTERSIGN_DB_TEST=1` and a database; 73 passed and 6 skipped without one |
