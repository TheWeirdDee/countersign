# Protect one API endpoint (Hono, local mode)

From a clean clone to a refused request and an accepted one, on Concordium testnet. About 10 minutes.

## Before you start

- Node 22 or later, and pnpm 11.
- A PostgreSQL database (14 or later, UTF8 encoding) you can write to. Both work: a plain local PostgreSQL 16, or Neon's free plan. With Docker (start Docker Desktop first):

  ```
  docker run -d --name countersign-db -p 5433:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=countersign postgres:16
  ```

  and `DATABASE_URL=postgres://postgres:postgres@localhost:5433/countersign`. Port 5433, not PostgreSQL's usual 5432, so a PostgreSQL already installed on your machine can't answer in the container's place. Hosts ending in `.neon.tech` use Neon's WebSocket driver; every other host uses plain TCP. CI runs this whole guide against `postgres:16` on every push.
- For the accepted request (step 3 below): a registered agent of your own. See [docs/quickstart-agent.md](../../docs/quickstart-agent.md). Steps 1 and 2 work without one.

The Countersign packages are workspace packages, not on npm yet, so this runs inside the repository.

## Run it

Commands are for bash (on Windows, Git Bash). A PowerShell version of the one line that differs is below.

**Setup, once**, from wherever you keep code:

```
git clone https://github.com/TheWeirdDee/countersign && cd countersign
cp .env.example .env.local
pnpm install --frozen-lockfile
```

Open `.env.local` and replace the placeholder on the `DATABASE_URL=` line with your database's URL. Leave every other variable as it is (blank or default): this example needs nothing else. Then:

```
pnpm migrate                        # ends with "Done: N migration(s) applied." or "Done: the database is up to date."
pnpm site create my-api --name "My API" --host localhost
```

**Terminal 1**, from the repository root:

```
cd examples/protect-hono
COUNTERSIGN_SITE=my-api pnpm start
```

It prints `Listening on http://localhost:8787 (site "my-api")`. Use your own slug if you created a different one. If port 8787 is taken (it is also `wrangler dev`'s default), add `PORT=8790` here and in terminal 2.

**Terminal 2**, from the repository root:

```
cd examples/protect-hono
pnpm check
```

Expected output of `pnpm check` (the first run takes a few seconds while Concordium is looked up):

```
1. Unsigned request                          → 403  unsigned: Signed request required
2. Copied identity (Ada's key, wrong signer) → 403  bad_signature: Signature doesn't verify
3. Your registered agent: skipped. Set AGENT_JWK_FILE and SIGNATURE_AGENT (see docs/quickstart-agent.md).
```

With your own agent:

```
AGENT_JWK_FILE=./my-agent.jwk SIGNATURE_AGENT=https://my-agent.example/.well-known/http-message-signatures-directory pnpm check
```

In PowerShell:

```
$env:AGENT_JWK_FILE="./my-agent.jwk"; $env:SIGNATURE_AGENT="https://my-agent.example/.well-known/http-message-signatures-directory"; pnpm check
```

The last line then reads:

```
3. Your registered agent                     → 200  owner 3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he
```

That line is real output from 5 December 2026, using the demo agent Ada.

To stop the server, press Ctrl+C in terminal 1. On Windows, if port 8787 stays busy afterwards, a `node` process outlived pnpm: end it in Task Manager.

To remove the Docker database when you're done: `docker rm -f countersign-db` (this deletes its data).

The same guide is on the web at [countersign-live.vercel.app/docs#protect](https://countersign-live.vercel.app/docs#protect).

## What happened

- [`server.ts`](server.ts) mounts `countersign(localCountersign("my-api"))` on `/api/*`. Your handler only runs for requests that pass, and `c.get("countersign")` holds the decision: owner account, agent and decision id.
- Request 2 names Ada's real, public key directory and key id but signs with a different key. Her badge is valid, so a badge lookup would let it in. Countersign checks the signature against her published key and refuses it.
- Each request is written to the `decisions` table of your database, hash-chained.

## When something fails

| You see | Fix |
|---|---|
| `DATABASE_URL is not set` or a connection error | Set it in the repository's `.env.local`, then `pnpm migrate`. |
| `role "postgres" does not exist` or `password authentication failed` | Another PostgreSQL on your machine is answering on that port instead of the container. Use the guide's `-p 5433:5432` (or another free port) and the same port in `DATABASE_URL`: `docker rm -f countersign-db`, then run the `docker run` line again. |
| `Nothing is accepting connections` | Start Docker Desktop (or your PostgreSQL), then `docker start countersign-db`. |
| `pnpm migrate` says the encoding is `WIN1252` (or another non-UTF8) | Recreate the database as UTF8: `createdb -E UTF8 -T template0 countersign`. Windows installers often default to WIN1252. |
| 500, and the server logs `Countersign site "my-api" not found` | Run `pnpm site create my-api ...`, or set `COUNTERSIGN_SITE` to your slug. |
| Step 2 shows `registry_unavailable` | Concordium's Agent Registry and the gRPC fallback were both unreachable. Retry; check your network. |
| Step 3 shows `unbound_key`, `no_agent` or `card_mismatch` | Finish `pnpm countersign setup` for your agent; it reruns only the missing steps. |
| Step 3 shows `directory_unreachable` | Your key directory must be served over https at `SIGNATURE_AGENT`. |

## Next

- Rules (charge, rate-limit, block an owner): [docs/quickstart-site.md](../../docs/quickstart-site.md#4-rules).
- No database on your side: create a key with `pnpm site key my-api` and use remote mode or the [Cloudflare Worker](../worker/).
