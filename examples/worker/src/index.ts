/**
 * Countersign in front of any origin, on Cloudflare Workers. Each request is checked by the Countersign Console
 * (remote mode, site API key); refusals are answered here, allowed requests are proxied to ORIGIN_URL with the
 * Countersign-Result header added.
 */
import { remoteCountersign } from "@countersign/verify/remote";

interface Env {
  ORIGIN_URL: string;
  COUNTERSIGN_API_URL: string;
  COUNTERSIGN_API_KEY: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cs = remoteCountersign({ apiUrl: env.COUNTERSIGN_API_URL, apiKey: env.COUNTERSIGN_API_KEY });
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : new Uint8Array(await request.clone().arrayBuffer());
    const r = await cs.enforce(request, body, request.headers.get("cf-connecting-ip") ?? undefined);
    if (r.kind === "respond") return r.response;

    const incoming = new URL(request.url);
    const target = new URL(incoming.pathname + incoming.search, env.ORIGIN_URL);
    const res = await fetch(new Request(target, { method: request.method, headers: request.headers, body: body ?? null, redirect: "manual" }));
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(r.headers)) out.headers.set(k, v);
    return out;
  },
};
