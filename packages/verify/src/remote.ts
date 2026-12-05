import type { Decision } from "@countersign/core";
import type { EnforceResult } from "./enforce";
import type { Enforcer } from "./types";

function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * Remote mode: forward each request's method, URL, headers and body to the Countersign Console's
 * `POST /api/v1/verify` (site API key). Works in Cloudflare Workers and any fetch runtime.
 */
export function remoteCountersign(opts: { apiUrl: string; apiKey: string; timeoutMs?: number }): Enforcer {
  return {
    async enforce(request, body, clientIp): Promise<EnforceResult> {
      const headers: Record<string, string> = {};
      request.headers.forEach((v, k) => (headers[k] = v));
      let r: Response;
      try {
        r = await fetch(new URL("/api/v1/verify", opts.apiUrl), {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
          body: JSON.stringify({ method: request.method, url: request.url, headers, bodyB64: body && body.length ? b64(body) : undefined, clientIp }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
        });
      } catch (e) {
        const p = { title: "Couldn't reach Countersign", status: 503, detail: "The verifier didn't answer. The request was not allowed.", reason: "registry_unavailable" };
        return { kind: "respond", response: new Response(JSON.stringify(p), { status: 503, headers: { "content-type": "application/problem+json", "retry-after": "15" } }), decision: { id: "", reason: "registry_unavailable" } as unknown as Decision };
      }
      const j = (await r.json().catch(() => ({}))) as { kind?: "pass" | "respond"; decision: Decision; headers: Record<string, string>; status?: number; body?: string };
      if (j.kind !== "pass" && j.kind !== "respond") {
        // The verify API itself refused (bad or revoked API key, unknown site) or answered with something else: fail closed.
        const p = { title: "Countersign rejected this site's configuration", status: 503, detail: `The verify API answered ${r.status}. The request was not allowed.`, reason: "registry_unavailable" };
        return { kind: "respond", response: new Response(JSON.stringify(p), { status: 503, headers: { "content-type": "application/problem+json" } }), decision: { id: "", reason: "registry_unavailable" } as unknown as Decision };
      }
      if (j.kind === "pass") return { kind: "pass", decision: j.decision, headers: j.headers };
      return { kind: "respond", decision: j.decision, response: new Response(j.body ?? "", { status: j.status ?? 403, headers: j.headers }) };
    },
  };
}
