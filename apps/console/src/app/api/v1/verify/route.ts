import { localCountersign } from "@countersign/verify/local";
import { siteForApiKey } from "@/lib/api-keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Enforcer = ReturnType<typeof localCountersign>;
const enforcers = new Map<string, Enforcer>();

/**
 * Remote verification for sites that can't run the verifier themselves (e.g. a Cloudflare Worker).
 * Body: { method, url, headers, bodyB64?, clientIp? }. Auth: the site's API key.
 */
export async function POST(req: Request) {
  const site = await siteForApiKey(req.headers.get("authorization"));
  if (!site) return Response.json({ error: "invalid API key" }, { status: 401 });
  let j: { method?: string; url?: string; headers?: Record<string, string>; bodyB64?: string; clientIp?: string };
  try {
    j = await req.json();
  } catch {
    return Response.json({ error: "body must be JSON" }, { status: 400 });
  }
  if (!j.method || !j.url || typeof j.headers !== "object") return Response.json({ error: "method, url and headers are required" }, { status: 400 });
  let url: URL;
  try {
    url = new URL(j.url);
  } catch {
    return Response.json({ error: "url is not valid" }, { status: 400 });
  }
  if (url.host !== site.hostname) return Response.json({ error: `this key is for ${site.hostname}` }, { status: 403 });
  const body = j.bodyB64 ? new Uint8Array(Buffer.from(j.bodyB64, "base64")) : undefined;
  if (body && body.length > 1024 * 1024) return Response.json({ error: "body over 1 MiB" }, { status: 413 });

  let cs = enforcers.get(site.slug);
  if (!cs) enforcers.set(site.slug, (cs = localCountersign(site.slug)));
  const r = await cs.enforce(new Request(url, { method: j.method, headers: j.headers }), body, j.clientIp);
  if (r.kind === "pass") return Response.json({ kind: "pass", decision: r.decision, headers: r.headers });
  const headers: Record<string, string> = {};
  r.response.headers.forEach((v, k) => (headers[k] = v));
  return Response.json({ kind: "respond", decision: r.decision, status: r.response.status, headers, body: await r.response.text() });
}
