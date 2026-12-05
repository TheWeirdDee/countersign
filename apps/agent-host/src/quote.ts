import type { Hono } from "hono";
import type { Decision } from "@countersign/core";
import { createSignedFetch } from "@countersign/agent";
import { agentKey } from "./agents";

const STORE_URL = process.env.STORE_URL ?? "https://northwind-countersign.vercel.app";
const ADA_DIRECTORY = "https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory";
const FEE = 0.03; // Ada's sourcing fee on top of the store's list price

/**
 * Ada's paid quote service. Callers are checked by Countersign (site "ada-quotes": verified agents only, charged per
 * request with x402 to Ada's agent wallet). Ada answers by reading the store's catalogue with her own signed request.
 */
export function mountQuote(app: Hono) {
  let mw: ((c: any, next: () => Promise<void>) => Promise<Response | void>) | undefined;
  app.use("/quote", async (c, next) => {
    const host = c.req.header("x-forwarded-host") ?? new URL(c.req.url).host;
    if (!host.startsWith("ada")) return c.json({ error: "Only Ada sells quotes" }, 404);
    if (!mw) {
      const [{ countersign }, { localCountersign }] = await Promise.all([import("@countersign/verify/hono"), import("@countersign/verify/local")]);
      mw = countersign(localCountersign(process.env.ADA_SITE_SLUG ?? "ada-quotes")) as never;
    }
    return mw!(c, next);
  });

  app.get("/quote", async (c) => {
    const sku = c.req.query("sku") ?? "";
    const qty = Number(c.req.query("qty") ?? "1");
    if (!/^NW-\d{4}$/.test(sku) || !(qty >= 1 && qty <= 1000)) return c.json({ error: "Use ?sku=NW-1001&qty=1..1000" }, 400);
    const key = agentKey("ada");
    if (!key) return c.json({ error: "Ada's key isn't configured" }, 503);
    const f = createSignedFetch({ key, signatureAgent: ADA_DIRECTORY, validitySeconds: 60 });
    const res = await f(`${STORE_URL}/api/catalog`);
    if (!res.ok) return c.json({ error: `The store refused Ada (${res.status})`, store: await res.json().catch(() => null) }, 502);
    const cat = (await res.json()) as { products: Array<{ sku: string; name: string; priceEur: string }>; decision: string };
    const p = cat.products.find((x) => x.sku === sku);
    if (!p) return c.json({ error: "Northwind doesn't list that SKU" }, 404);
    const unit = Number(p.priceEur);
    const caller = (c.get as (k: string) => Decision)("countersign");
    return c.json({
      quote: { sku, name: p.name, qty, unitEur: unit.toFixed(2), feePct: FEE * 100, totalEur: (unit * qty * (1 + FEE)).toFixed(2) },
      preparedBy: "Ada (Countersign demo agent)",
      source: { store: STORE_URL, storeDecision: cat.decision },
      paidBy: caller?.owner?.account ?? null,
      note: "Demo quote from a test catalogue; nothing is sold.",
    });
  });
}
