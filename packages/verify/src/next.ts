import type { Decision } from "@countersign/core";
import type { Enforcer } from "./types";

type Handler<C> = (req: Request, ctx: C & { countersign: Decision }) => Response | Promise<Response>;

/**
 * Next.js route-handler wrapper (Node runtime):
 *   export const GET = withCountersign(cs, async (req, { countersign }) => Response.json({...}));
 */
export function withCountersign<C extends object = object>(cs: Enforcer, handler: Handler<C>) {
  return async (req: Request, ctx: C) => {
    const method = req.method.toUpperCase();
    const body = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(await req.clone().arrayBuffer());
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? undefined;
    const r = await cs.enforce(req, body, ip);
    if (r.kind === "respond") return r.response;
    const res = await handler(req, { ...(ctx ?? ({} as C)), countersign: r.decision });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(r.headers)) out.headers.set(k, v);
    return out;
  };
}
