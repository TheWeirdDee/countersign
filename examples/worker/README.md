# Countersign on Cloudflare Workers

A Worker that puts Countersign in front of any origin. It runs in remote mode, so there's no database on your side. Each request's method, URL, headers and body go to the Countersign console's `POST /api/v1/verify` with your site's API key.

- If the answer is a refusal, the Worker returns it to the caller.
- If the request is allowed, the Worker proxies it to `ORIGIN_URL` and adds the `Countersign-Result` header.

## What leaves your infrastructure, and failure handling

- For each request to a protected path, the Worker sends its method, full URL, all request headers, the client IP (`cf-connecting-ip`) and, for requests with a body, the exact body bytes to `COUNTERSIGN_API_URL/api/v1/verify`, authenticated with your site API key. Headers include cookies and authorization headers if the caller sent them; route the Worker (Cloudflare routes) only to agent-facing API paths.
- The answer is either *pass* (with a `Countersign-Result` header to add) or a complete refusal response, which the Worker returns as is.
- If the verify API can't be reached or times out, the Worker refuses with 503 and `Retry-After: 15`. It never lets an unchecked request through.
- Keys are scoped to one site. Revoke one with `pnpm site revoke <prefix>`; from the next request the verify API rejects it (401) and the Worker answers 503, so nothing passes on a revoked key.

## Run it

1. Create an API key for your site:

   ```
   pnpm site key <site-slug>     # from the repository root; revoke with pnpm site revoke <prefix>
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
