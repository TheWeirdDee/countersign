# Protect one API endpoint (Hono, local mode)

From a clean clone to a refused request and an accepted one, on Concordium testnet. About 10 minutes.

## Before you start

- Node 22 and pnpm 11.
- A Postgres 16 database you can write to. Neon's free plan works.
- For the accepted request (step 3 below): a registered agent of your own. See [docs/quickstart-agent.md](../../docs/quickstart-agent.md). Steps 1 and 2 work without one.

The Countersign packages are workspace packages, not on npm yet, so this runs inside the repository.

## Run it

```
git clone https://github.com/TheWeirdDee/countersign && cd countersign
pnpm install --frozen-lockfile
cp .env.example .env.local          # set DATABASE_URL; nothing else is needed for this example
pnpm migrate
pnpm site create my-api --name "My API" --host localhost
cd examples/protect-hono
pnpm start                          # terminal 1: Listening on http://localhost:8787 (site "my-api")
pnpm check                          # terminal 2
```

Expected output of `pnpm check`:

```
1. Unsigned request                          → 403  unsigned: Signed request required
2. Copied identity (Ada's key, wrong signer) → 403  bad_signature: Signature doesn't verify
3. Your registered agent: skipped. Set AGENT_JWK_FILE and SIGNATURE_AGENT (see docs/quickstart-agent.md).
```

With your own agent:

```
AGENT_JWK_FILE=./my-agent.jwk \
SIGNATURE_AGENT=https://my-agent.example/.well-known/http-message-signatures-directory \
pnpm check
...
3. Your registered agent                     → 200  owner 3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he
```

That last line is real output from 5 December 2026, using the demo agent Ada.

## What happened

- [`server.ts`](server.ts) mounts `countersign(localCountersign("my-api"))` on `/api/*`. Your handler only runs for requests that pass, and `c.get("countersign")` holds the decision: owner account, agent and decision id.
- Request 2 names Ada's real, public key directory and key id but signs with a different key. Her badge is valid, so a badge lookup would let it in. Countersign checks the signature against her published key and refuses it.
- Each request is written to the `decisions` table of your database, hash-chained.

## When something fails

| You see | Fix |
|---|---|
| `DATABASE_URL is not set` or a connection error | Set it in the repository's `.env.local`, then `pnpm migrate`. |
| 500, and the server logs `Countersign site "my-api" not found` | Run `pnpm site create my-api ...`, or set `COUNTERSIGN_SITE` to your slug. |
| Step 2 shows `registry_unavailable` | Concordium's Agent Registry and the gRPC fallback were both unreachable. Retry; check your network. |
| Step 3 shows `unbound_key`, `no_agent` or `card_mismatch` | Finish `pnpm countersign setup` for your agent; it reruns only the missing steps. |
| Step 3 shows `directory_unreachable` | Your key directory must be served over https at `SIGNATURE_AGENT`. |

## Next

- Rules (charge, rate-limit, block an owner): [docs/quickstart-site.md](../../docs/quickstart-site.md#4-rules).
- No database on your side: create a key with `pnpm site key my-api` and use remote mode or the [Cloudflare Worker](../worker/).
