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
| Same payment sent twice | HTTP 200; served from the first settlement, no second transfer |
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
