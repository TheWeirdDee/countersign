# Countersign on Cloudflare Workers

A Worker that puts Countersign in front of any origin. It runs in remote mode, so there's no database on your side. Each request's method, URL, headers and body go to the Countersign console's `POST /api/v1/verify` with your site's API key.

- If the answer is a refusal, the Worker returns it to the caller.
- If the request is allowed, the Worker proxies it to `ORIGIN_URL` and adds the `Countersign-Result` header.

## Run it

1. Create an API key for your site:

   ```
   cd apps/console && node --env-file=../../.env.local --import tsx scripts/create-api-key.ts <site-slug>
   ```

2. Set `ORIGIN_URL` in `wrangler.toml`. The hostname the Worker serves must be the site's hostname in Countersign.

3. Then run or deploy it:

   ```
   npx wrangler secret put COUNTERSIGN_API_KEY      # or put it in .dev.vars (gitignored) for wrangler dev
   npx wrangler dev                                 # local, in workerd
   npx wrangler deploy                              # needs a Cloudflare account
   ```

## Tested in workerd

The demo doesn't deploy this Worker, because that needs a Cloudflare account. On 5 December 2026 it was run in Cloudflare's runtime (workerd) with `wrangler dev`, against the live console and the Northwind demo site:

```
npx wrangler@4 dev --host northwind-countersign.vercel.app --var ORIGIN_URL:https://northwind-countersign.vercel.app
```

| Request to the Worker | Result |
|---|---|
| Ada, signed, `GET /agents` | 200 from the origin, with `Countersign-Result: outcome="verified", action="allow", owner="3i86D8Zw…s6he"` |
| Impostor (Ada's directory and key id, its own key), `GET /agents` | 403 `bad_signature`, answered by the Worker |
| Unsigned, `GET /agents` | 200 `outcome="unverified", action="allow"` (the site lets unsigned visitors browse) |
| Unsigned, `GET /api/ping` | 403 `unsigned` (rule: the API needs a verified agent) |

`--host` makes the Worker see requests as if they arrived at the demo site's hostname, which the API key is bound to.
