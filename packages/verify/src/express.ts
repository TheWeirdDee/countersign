import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from "express";
import type { Enforcer } from "./types";

/**
 * Express middleware. Mount after express.raw() for all content types so the exact body bytes are available
 * (they're bound to the signature through Content-Digest).
 */
export function countersignExpress(cs: Enforcer, opts: { trustProxy?: boolean } = {}) {
  return async (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
    try {
      const proto = opts.trustProxy ? (req.headers["x-forwarded-proto"] as string) ?? req.protocol : req.protocol;
      const host = opts.trustProxy ? (req.headers["x-forwarded-host"] as string) ?? req.headers.host : req.headers.host;
      const url = `${proto}://${host}${req.originalUrl}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      const body = Buffer.isBuffer(req.body) && req.body.length > 0 ? new Uint8Array(req.body) : undefined;
      const r = await cs.enforce(new Request(url, { method: req.method, headers }), body, req.ip);
      if (r.kind === "respond") {
        res.status(r.response.status);
        r.response.headers.forEach((v, k) => res.setHeader(k, v));
        res.send(Buffer.from(await r.response.arrayBuffer()));
        return;
      }
      (res.locals as Record<string, unknown>).countersign = r.decision;
      for (const [k, v] of Object.entries(r.headers)) res.setHeader(k, v);
      next();
    } catch (e) {
      next(e);
    }
  };
}
