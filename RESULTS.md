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
| Reuse in the live record (7 December): one signed payment, [`d00e628f…`](https://ccdexplorer.io/testnet/transaction/d00e628fd870d4ab7985413b45cc29e94b0a89ebe0b7b2afed1d28827132bd53) | [HTTP 200, paid](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25110-f3a4-71f2-b704-12dcd976c011) at 15:13:15 UTC, then [402 `payment_invalid`](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25111-1b6a-732e-be76-73d41a9d696b) and [402 `payment_invalid`](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25111-2511-7bdc-bf06-624039603b47) for the same payment 10 and 12 seconds later, each naming the original transaction |
| Age rule before a proof exists: Ada → `/restricted` | HTTP 403 `attribute_required` with the proof link ([decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a254c7-0ede-711b-b9b2-e7bef42356df)) |
| The full age loop for one owner account, 3i86…s6he (8–9 December) | Ada refused with HTTP 403 `attribute_required` and the proof link ([decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a2577e-3d35-7afd-9145-89d74b1f09c3)); the owner proved "18 or older" from the Concordium Browser Wallet, accepted 9 December 05:13 UTC, valid until 8 January 2027; the same request then got HTTP 200 ([decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a25939-366f-71b2-a19f-25d234054a42)). The [evidence page](https://countersign-live.vercel.app/evidence#identity) shows all three steps. |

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
| Unit tests (at `7bd1649`) | 82 of 82 passed with `COUNTERSIGN_DB_TEST=1` and a database; 76 passed and 6 skipped without one |

### Outside quickstart trial, 8 December 2026

Timothy ([winsznx](https://github.com/winsznx)), who isn't part of the project, had an AI assistant (Claude) run [`examples/protect-hono`](examples/protect-hono/) on his Mac at commit `d4864c5`, following the guide as written. It tests whether the guide works without help from us, not how a person experiences reading it. He sent back the output, timing and problems, and agreed to be named and quoted.

Setup: macOS 27.0 (Apple Silicon), Node 24.19.0, pnpm 11.5.0, Docker `postgres:16`. About 1.5 minutes from `git clone` to the output, 1 minute of it `pnpm install`. Install, migrate (5 migrations), site create, `pnpm start` and `pnpm check` matched the guide; the first check took 4 seconds. The optional step 3, with his own registered agent, wasn't tried.

```
1. Unsigned request                          → 403  unsigned: Signed request required
2. Copied identity (Ada's key, wrong signer) → 403  bad_signature: Signature doesn't verify
3. Your registered agent: skipped. Set AGENT_JWK_FILE and SIGNATURE_AGENT (see docs/quickstart-agent.md).
```

| Problem reported | Fixed |
|---|---|
| "I already had PostgreSQL running on port 5432. Your docker run command still 'succeeded', then pnpm migrate failed with: error: role "postgres" does not exist (buried above a long stack trace)." | The guide's container now listens on 5433 (named `countersign-db`). `pnpm migrate` and `pnpm site` print one sentence instead of a stack trace, naming the server they reached and the likely cause; reproduced locally against a second PostgreSQL with no `postgres` role. Both errors are in the troubleshooting table |
| The guide said `DATABASE_URL` is on line 5 of `.env.local`; it's on line 7 | The guide names the line by its content instead of a number |
| It didn't say Docker Desktop has to be running | Said where the Docker command is, and in the error for "nothing listening" |
| It didn't say how to stop or remove the container | `docker rm -f countersign-db` at the end of the guide and the docs page |

### Later on 8 December: a fallback crash, outages in the demo, payment recovery

An outside re-audit saw Compare give Ada HTTP 503 `registry_unavailable` once ([decision](https://countersign-live.vercel.app/app/sites/northwind/decisions/01a254e6-da82-7025-ab69-fe73d7208427), 09:05 UTC, no checks recorded), and the live end-to-end run on `7bd1649` failed at the same step. The store's logs gave the cause: `ReferenceError: __dirname is not defined` inside the Concordium SDK. Since `fde4e2f`, an index answer of "key not bound" is confirmed with a direct chain read, and in the bundled store that chain reader couldn't load the SDK. The request was refused (fail closed), but reported as an outage. Fixed the same day:

| Change | Checked how |
|---|---|
| The store and agent host load the Concordium SDK from `node_modules` instead of bundling it | The bundled reader reproduced the error locally; the unbundled one read the chain. Vercel's file tracer (`@vercel/nft`) includes the SDK and its WebAssembly in the function |
| A chain reader that can't load now counts as "registry unavailable" (falls back, or fails closed with that reason), never as a crash | unit tests |
| Compare retries a read-only request once after a 503 `registry_unavailable`; a second outage is shown as "Registry temporarily unavailable", never as Ada refused or allowed | [`e2e/outage.spec.ts`](e2e/outage.spec.ts) (API answers replaced in the browser), [`apps/console/test/demo-outcome.test.ts`](apps/console/test/demo-outcome.test.ts) |
| Every Try it run ends with an explicit outcome checked against what the scenario should show; only that is "Done". A stream that ends without its final event is reported as cut off | same |
| The facilitator records the transaction hash (computed from the signed transaction) and its expiry **before** broadcasting; if that write fails, nothing is sent | [`apps/facilitator/test/recovery.test.ts`](apps/facilitator/test/recovery.test.ts): the same hash from the SDK's JSON and from the x402 wire form |
| Chain finalized, response lost: retrying the same request returns the original receipt and the one execution paid for, with no second transfer; racing retries get exactly one execution | [`packages/verify/test/payment-recovery.test.ts`](packages/verify/test/payment-recovery.test.ts), and [`payment-claim.test.ts`](packages/verify/test/payment-claim.test.ts) on PostgreSQL 16 (12 racing claims, 1 wins) |
| A transaction the chain has no record of is failed only after its expiry; until then it stays unknown | same facilitator tests |
| The fee reservation is the transaction's energy limit × the chain's energy price + 25%, with an energy cap of 1,500 per settlement (a transfer uses 635) | same; price read from testnet chain parameters: 10,453 µCCD per energy at 10:30 UTC |
| The owner wallet pages take the network from the server's configuration (genesis check, explorer links, messages) instead of assuming testnet | [`packages/core/test/public-network.test.ts`](packages/core/test/public-network.test.ts); not yet dry-run against a mainnet wallet |
| The ban scenario runs one at a time: a visitor who starts it while another run is in progress is told so and nothing is sent, so two visitors never see each other's block (added later the same day) | [`apps/console/test/ban-lock.test.ts`](apps/console/test/ban-lock.test.ts): 6 simultaneous starts, 1 runs |
| Ada's shopping run (re-audit, 8 December): checkout 201 with an order link, then Ada's closing summary, was reported "unexpected" because the summary was judged as a request with no answer | Narration is marked as such and never judged; a shopping run is "Done" only with a 201 checkout and its order link. Regression tests for the exact sequence seen live and for a run that never reaches checkout |
| A normal settlement and a recovery retry finishing at the same time could each run the handler once for one transfer (code review, not seen live) | Both paths take the same atomic claim before running the handler; the other gets the original receipt. [`payment-recovery.test.ts`](packages/verify/test/payment-recovery.test.ts) holds the original settlement open while a recovery retry runs: one transfer, one execution. The test fails without the fix |
| Unit tests | 104 of 104 passed with `COUNTERSIGN_DB_TEST=1` and a database (108 with the ban test and the database-error messages) |

Live after deploying commit `3476f13` (10:01 UTC): the live end-to-end suite passed (70 passed, 4 opt-in skipped), and a Pay per request run settled both payments through the new facilitator code. Each had its hash and expiry on record before broadcast, reserved 8.327232 test CCD (energy limit × testnet energy price + 25%), and paid an actual sponsor fee of 6.661716 test CCD, read from the chain. Testnet's exchange rate had moved since the morning's 7.13. No store errors were logged after the deploy. The direct chain fallback runs only when the index misses a binding, so it hasn't been seen running in production yet; the bundle was checked locally and with Vercel's tracer, as above.
