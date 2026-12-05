# Quickstart: protect a site

This guide puts Countersign in front of an API so that signed agents with a verified Concordium owner get in and everything else follows your rules. It uses Concordium testnet.

The packages are not on npm yet. Work from a clone of this repository, or copy `packages/core` and `packages/verify` into your workspace.

**You need:** Node 22, pnpm 11, and a Postgres 16 database you can write to (Neon's free plan works). A complete, tested version of steps 1 and 2 with expected output is [`examples/protect-hono`](../examples/protect-hono/).

**How sites are created today:** there is no self-serve sign-up. You run Countersign against your own database and create sites and API keys with `pnpm site`. The public console at countersign-live.vercel.app is a read-only demo of the Northwind store; it can't create sites for you.

## 1. Database and site

```
cp .env.example .env.local      # set DATABASE_URL (any Postgres 16; Neon's free plan works)
pnpm install --frozen-lockfile
pnpm migrate
pnpm site create my-site --name "My API" --host api.example.com
# options: --unsigned block|browse_only (default block), --pay-to <testnet account> for charge rules,
#          --member <username> to manage it in your console (create the login first: ADMIN_USERNAME and ADMIN_PASSWORD, then pnpm seed)
pnpm site list
```

## 2. Add the middleware

Local mode reads and writes your own Postgres. The site slug must match a site in the `sites` table.

```ts
// Hono
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const cs = localCountersign("my-site");
app.use("/api/*", countersign(cs));
app.get("/api/data", (c) => c.json({ owner: c.get("countersign").owner?.account }));
```

```ts
// Express: mount after express.raw() so the exact body bytes are available (they're bound by Content-Digest)
import { countersignExpress } from "@countersign/verify/express";
app.use(express.raw({ type: "*/*" }));
app.use("/api", countersignExpress(localCountersign("my-site")));
```

```ts
// Next.js route handler (Node runtime)
import { withCountersign } from "@countersign/verify/next";
export const GET = withCountersign(localCountersign("my-site"), async (req, { countersign }) =>
  Response.json({ agent: countersign.agent?.name }));
```

Every response gets a `Countersign-Result` header. Refusals are `application/problem+json` with a `reason` from [reason-codes.md](reference/reason-codes.md) and the decision id.

## 3. Or use remote mode (no database)

Create an API key for your site with `pnpm site key my-site` (it prints the key once and stores only its hash; revoke it with `pnpm site revoke <prefix>`, which takes effect on the next request). In remote mode your server sends each protected request's method, URL, headers and body to `POST /api/v1/verify` on the Countersign deployment you point it at. If that call fails, the request is refused with 503 (fail closed). Then use `remoteCountersign({ apiUrl, apiKey })` from `@countersign/verify/remote`. [`examples/worker`](../examples/worker/) is a complete Cloudflare Worker that proxies to your origin:

```
cd examples/worker
npx wrangler secret put COUNTERSIGN_API_KEY
npx wrangler deploy        # set ORIGIN_URL and COUNTERSIGN_API_URL in wrangler.toml first
```

## 4. Rules

In the console of your own deployment (`/app/sites/{site}/rules`, signed in as a site member), add rules and dry-run them against the last 24 hours of traffic before saving. Rules match on method, path glob (`*` within a segment, `**` across), outcome, owner and agent. The first match decides.

```json
{ "name": "Live stock is paid",
  "match": { "methods": ["GET"], "paths": ["/api/stock"], "outcomes": ["verified"] },
  "action": { "type": "charge", "amount": "0.01", "asset": "CCD", "requireAgentWallet": true } }
```

The available actions:

- `allow`
- `block`
- `rate_limit`, per owner
- `charge`, with x402
- `require_attribute`, an owner proof such as being 18 or older

To ban an owner, go to Owners → Ban. The ban applies to every agent bound to that owner's account.

## 5. Payments

A `charge` rule needs a facilitator. Run `apps/facilitator` with a funded sponsor account (`FACILITATOR_SPONSOR_ACCOUNT`, `FACILITATOR_SPONSOR_KEY`), and set `FACILITATOR_URL` and `FACILITATOR_API_KEY` for the site. The site's `payTo` account receives the CCD.
