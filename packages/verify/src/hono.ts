import type { MiddlewareHandler } from "hono";
import type { Decision } from "@countersign/core";
import type { Enforcer } from "./types";

/** Hono middleware: `app.use("/api/*", countersign(cs))`. Sets `c.get("countersign")` to the decision. */
export function countersign(cs: Enforcer): MiddlewareHandler<{ Variables: { countersign: Decision } }> {
  return async (c, next) => {
    const method = c.req.method.toUpperCase();
    const body = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(await c.req.raw.clone().arrayBuffer());
    const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip");
    const r = await cs.enforce(c.req.raw, body, ip);
    if (r.kind === "respond") return r.response;
    c.set("countersign", r.decision);
    await next();
    for (const [k, v] of Object.entries(r.headers)) c.res.headers.set(k, v);
  };
}
