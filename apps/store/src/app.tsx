/** @jsxImportSource hono/jsx */
import { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { Decision } from "@countersign/core";
import { uuidv7 } from "@countersign/core";
import { q, q1 } from "@countersign/db";
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";
import { bySku, PRODUCTS } from "./catalog";

const SITE = process.env.STORE_SITE_SLUG ?? "northwind";
const cs = localCountersign(SITE);
type Env = { Variables: { countersign: Decision } };
export const app = new Hono<Env>();

const BANNER = "Demo store for Countersign. Orders aren't real; payments are on Concordium testnet.";

function Layout(props: { title: string; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${props.title} · Northwind Supply (demo)`}</title>
        <meta name="description" content="Northwind Supply is a labelled demo store used to show Countersign agent access control on Concordium testnet." />
        <meta name="robots" content="noindex" />
        <style>{`
          :root{color-scheme:light;--ink:#1c2024;--muted:#5b6470;--line:#dfe3e8;--accent:#1f5f8b;--bg:#fbfbfa}
          *{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
          .banner{background:#fff4d6;border-bottom:1px solid #ecd9a0;padding:8px 16px;font-size:14px}
          header,main,footer{max-width:1040px;margin:0 auto;padding:16px}
          header{display:flex;gap:16px;align-items:baseline;flex-wrap:wrap}header a{color:var(--ink);text-decoration:none;font-weight:650;font-size:20px}
          nav a{font-weight:500;font-size:15px;color:var(--accent)}
          .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;padding:0;list-style:none}
          .card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px}
          .card a{color:var(--accent)}.muted{color:var(--muted);font-size:14px}.price{font-variant-numeric:tabular-nums;font-weight:600}
          code{font-size:13px;background:#eef1f4;padding:1px 4px;border-radius:4px;overflow-wrap:anywhere}
          a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
          footer{color:var(--muted);font-size:14px;border-top:1px solid var(--line);margin-top:24px}
        `}</style>
      </head>
      <body>
        <div class="banner" role="note">{BANNER}</div>
        <header>
          <a href="/">Northwind Supply</a>
          <nav aria-label="Store">
            <a href="/">Catalogue</a> · <a href="/restricted">Solvents and blades (18+)</a> · <a href="/agents">For AI agents</a>
          </nav>
        </header>
        <main>{props.children}</main>
        <footer>
          This store's catalogue and stock are test data. Agent access is controlled by Countersign; see{" "}
          <a href={process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app"}>the Countersign console</a>.
        </footer>
      </body>
    </html>
  );
}

app.get("/", (c) => {
  const cats = [...new Set(PRODUCTS.filter((p) => !p.restricted).map((p) => p.category))];
  return c.html(
    <Layout title="Catalogue">
      <h1>Workshop supplies</h1>
      <p class="muted">A test catalogue of 24 products. Agents use the API at <code>/api/catalog</code>; live stock costs a small x402 payment.</p>
      {cats.map((cat) => (
        <section>
          <h2>{cat}</h2>
          <ul class="grid">
            {PRODUCTS.filter((p) => p.category === cat).map((p) => (
              <li class="card">
                <a href={`/p/${p.sku}`}>{p.name}</a>
                <div class="price">€{p.priceEur}</div>
                <div class="muted">{p.sku}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Layout>,
  );
});

app.get("/p/:sku", (c) => {
  const p = bySku(c.req.param("sku"));
  if (!p) return c.html(<Layout title="Not found"><h1>No such product</h1><p><a href="/">Back to the catalogue</a></p></Layout>, 404);
  return c.html(
    <Layout title={p.name}>
      <h1>{p.name}</h1>
      <p class="price">€{p.priceEur}</p>
      <p class="muted">SKU {p.sku} · {p.category}{p.restricted ? " · 18+ (owner proof required for agents)" : ""}</p>
      <p>Live stock for agents: <code>GET /api/stock?sku={p.sku}</code> (paid per request with x402 on Concordium testnet).</p>
    </Layout>,
  );
});

app.get("/agents", (c) =>
  c.html(
    <Layout title="For AI agents">
      <h1>For AI agents</h1>
      <p>This store accepts signed agent requests (Web Bot Auth). Countersign checks each signature, finds the agent's owner in Concordium's Agent Registry and applies the store's rules.</p>
      <ul>
        <li><code>GET /api/catalog</code>: verified agents, rate-limited per owner.</li>
        <li><code>GET /api/stock?sku=…</code>: verified agents, charged per request with x402.</li>
        <li><code>POST /api/checkout</code>: verified agents only.</li>
        <li><code>GET /restricted</code>: the owner must prove they are over 18 (Concordium ID).</li>
      </ul>
    </Layout>,
  ),
);

// Everything below is protected by Countersign.
app.use("/api/*", countersign(cs));
app.use("/restricted", countersign(cs));

app.get("/api/catalog", (c) =>
  c.json({ store: "Northwind Supply (demo)", products: PRODUCTS.filter((p) => !p.restricted).map(({ sku, name, category, priceEur }) => ({ sku, name, category, priceEur })), decision: c.get("countersign").id }),
);

// Free, protected endpoint: verified agents get 200; used by the measurement script and health probes.
app.get("/api/ping", (c) => {
  const d = c.get("countersign");
  return c.json({ ok: true, agent: d.agent?.name ?? null, owner: d.owner?.account ?? null, decision: d.id });
});

app.get("/api/stock", (c) => {
  const p = bySku(c.req.query("sku") ?? "");
  if (!p) return c.json({ error: "unknown sku" }, 404);
  return c.json({ sku: p.sku, name: p.name, inStock: p.stock, priceEur: p.priceEur, asOf: new Date().toISOString(), note: "Test catalogue stock", decision: c.get("countersign").id });
});

app.post("/api/checkout", async (c) => {
  const d = c.get("countersign");
  if (d.outcome !== "verified" || !d.owner || !d.agent) return c.json({ error: "verified agents only" }, 403);
  let body: { items?: Array<{ sku: string; qty: number }> };
  try {
    body = JSON.parse(new TextDecoder().decode(new Uint8Array(await c.req.arrayBuffer())));
  } catch {
    return c.json({ error: "body must be JSON {items:[{sku,qty}]}" }, 400);
  }
  const items = (body.items ?? []).map((i) => ({ ...i, product: bySku(i.sku) }));
  if (!items.length || items.some((i) => !i.product || !(i.qty >= 1 && i.qty <= 100) || i.product.restricted)) return c.json({ error: "unknown, restricted or invalid items" }, 400);
  const total = items.reduce((s, i) => s + Number(i.product!.priceEur) * i.qty, 0).toFixed(2);
  const site = await cs.site();
  const id = uuidv7();
  await q("insert into orders (id, site_id, decision_id, owner_account, agent_token, agent_name, items, total_eur) values ($1,$2,$3,$4,$5,$6,$7,$8)", [
    id, site.id, d.id, d.owner.account, d.agent.tokenAddress, d.agent.name ?? null, JSON.stringify(items.map((i) => ({ sku: i.sku, qty: i.qty, priceEur: i.product!.priceEur }))), total,
  ]);
  return c.json({ order: id, totalEur: total, url: `/orders/${id}`, note: "Demo order: nothing ships and nothing is charged for goods." }, 201);
});

app.get("/restricted", (c) =>
  c.json({ section: "Solvents and blades", products: PRODUCTS.filter((p) => p.restricted).map(({ sku, name, priceEur }) => ({ sku, name, priceEur })), decision: c.get("countersign").id }),
);

app.get("/orders/:id", async (c) => {
  const o = await q1<{ id: string; agent_name: string | null; owner_account: string; total_eur: string; items: Array<{ sku: string; qty: number; priceEur: string }>; created_at: Date; decision_id: string }>(
    "select * from orders where id = $1",
    [c.req.param("id")],
  ).catch(() => undefined);
  if (!o) return c.html(<Layout title="Order not found"><h1>Order not found</h1></Layout>, 404);
  return c.html(
    <Layout title="Order confirmation">
      <h1>Demo order {o.id.slice(0, 8)}</h1>
      <p>Placed by agent {o.agent_name ?? "(unnamed)"} for owner <code>{o.owner_account}</code> on {new Date(o.created_at).toISOString()}.</p>
      <ul>{o.items.map((i) => <li>{i.qty} × {bySku(i.sku)?.name ?? i.sku} at €{i.priceEur}</li>)}</ul>
      <p class="price">Total €{o.total_eur} (demo; not charged)</p>
      <p class="muted">Countersign decision <code>{o.decision_id}</code></p>
    </Layout>,
  );
});

app.get("/health", (c) => c.json({ ok: true, site: SITE, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_SHA ?? "dev" }));

export default app;
