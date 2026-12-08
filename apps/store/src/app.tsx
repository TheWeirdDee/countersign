/** @jsxImportSource hono/jsx */
import { Hono } from "hono";
import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import type { Decision } from "@countersign/core";
import { uuidv7 } from "@countersign/core";
import { q, q1 } from "@countersign/db";
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";
import { bySku, PRODUCTS } from "./catalog";

const SITE = process.env.STORE_SITE_SLUG ?? "northwind";
const cs = localCountersign(SITE);
// An isolated copy of the catalogue for the console's "Block the owner" scenario: its own Countersign site, so a demo
// block or rate-limit there never affects requests to /api/*.
const BAN_SITE = process.env.STORE_BAN_SITE_SLUG ?? "northwind-ban";
const csBan = localCountersign(BAN_SITE);
type Env = { Variables: { countersign: Decision } };
export const app = new Hono<Env>();

const CSS = `
          :root{color-scheme:dark;--ink:#ededea;--ink2:#b9beba;--muted:#8d948f;--line:#252a26;--line2:#1b1f1c;--surface:#101311;--raised:#161a17;--bg:#080a09;--accent:#86dcaa;--warn:#f0c674}
          *{box-sizing:border-box}
          body{margin:0;font:15px/1.6 ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica Neue,Arial,sans-serif;color:var(--ink);background:var(--bg);
            background-image:radial-gradient(ellipse 80% 480px at 50% -120px,rgba(134,220,170,.10),transparent 70%);background-repeat:no-repeat;-webkit-font-smoothing:antialiased}
          a{color:inherit}
          .banner{border-bottom:1px solid var(--line2);padding:8px 24px;font-size:12px;color:var(--warn);text-align:center;letter-spacing:.01em}
          .wrap{max-width:1120px;margin:0 auto;padding:0 24px}
          header.top{position:sticky;top:0;z-index:10;background:rgba(8,10,9,.7);backdrop-filter:blur(10px);border-bottom:1px solid var(--line2)}
          header.top .wrap{display:flex;align-items:center;gap:24px;height:56px}
          .brand{display:flex;align-items:center;gap:10px;font-weight:600;letter-spacing:-.01em;text-decoration:none}
          .brand i{display:inline-block;width:20px;height:20px;border-radius:6px;background:var(--ink);position:relative}
          .brand i:after{content:'';position:absolute;inset:6px;border-radius:2px;background:var(--bg)}
          nav.main{margin:0 auto;display:flex;gap:4px;font-size:13px}
          nav.main a{color:var(--ink2);text-decoration:none;padding:8px 12px;border-radius:6px}
          nav.main a:hover{color:var(--ink)}
          .cta{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:6px;background:var(--ink);color:var(--bg);font-size:13px;font-weight:500;text-decoration:none}
          .cta:hover{background:#fff}
          .eyebrow{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);display:flex;align-items:center;gap:8px;margin:0}
          .eyebrow:before{content:'';width:6px;height:6px;border-radius:50%;background:var(--accent)}
          h1,h2{letter-spacing:-.045em;line-height:1.02;font-weight:600;margin:0}
          h1{font-size:clamp(40px,6vw,68px);margin-top:20px}
          h1 span,h2 span{display:block;color:var(--muted)}
          h2{font-size:clamp(28px,3.4vw,40px);margin-top:16px}
          .lead{max-width:560px;color:var(--ink2);margin:20px 0 0}
          section{padding-top:88px}
          section.first{padding-top:0}
          .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;padding:0;list-style:none;margin:28px 0 0}
          .card{background:linear-gradient(180deg,rgba(255,255,255,.025),rgba(255,255,255,0) 40%),var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px;transition:border-color .15s}
          .card:hover{border-color:#3a413c}
          .card a{text-decoration:none;font-weight:500}
          .card a:hover{text-decoration:underline}
          .muted{color:var(--muted);font-size:13px}
          .price{font-variant-numeric:tabular-nums;font-weight:600;font-size:20px;letter-spacing:-.02em;margin-top:14px}
          .panel{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:28px;margin-top:28px}
          .api{list-style:none;padding:0;margin:0;display:grid;gap:8px}
          .api li{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;border:1px solid var(--line2);background:var(--bg);border-radius:10px;padding:12px 14px;font-size:14px;color:var(--ink2)}
          code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:var(--ink);overflow-wrap:anywhere}
          a:focus-visible,.cta:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
          footer.bottom{margin-top:120px;border-top:1px solid var(--line2)}
          footer.bottom .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;padding-top:28px;padding-bottom:28px;color:var(--muted);font-size:13px}
          footer.bottom a{color:var(--ink2)}
          main.wrap{padding-top:72px}
          .mobile-menu{display:none}
          .mobile-menu summary{display:grid;place-items:center;width:44px;height:44px;cursor:pointer;border:1px solid var(--line);border-radius:6px;list-style:none}
          .mobile-menu summary::-webkit-details-marker{display:none}
          .mobile-menu summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
          .mobile-menu nav{position:absolute;top:100%;left:0;right:0;z-index:20;max-height:calc(100dvh - 120px);overflow-y:auto;background:var(--bg);border-bottom:1px solid var(--line);padding:16px 24px;box-shadow:0 15px 30px rgba(0,0,0,.4)}
          .mobile-menu nav a{display:flex;align-items:center;min-height:44px;padding:8px 12px;text-decoration:none;border-radius:6px}
          .mobile-menu nav a:hover{background:var(--raised)}
          .brand{white-space:nowrap;flex-shrink:0}
          @media (max-width:1100px){nav.main{display:none}.mobile-menu{display:block;margin-left:auto}header.top .wrap{gap:12px}header.top .cta{display:none}main.wrap{padding-top:48px}}
          @media (max-width:400px){.wrap{padding-left:16px;padding-right:16px}.brand{font-size:14px}}
        `;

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
        <style>{raw(CSS)}</style>
      </head>
      <body>
        <div class="banner" role="note">{BANNER}</div>
        <header class="top">
          <div class="wrap">
            <a class="brand" href="/"><i aria-hidden="true"></i>Northwind Supply</a>
            <nav class="main" aria-label="Store">
              <a href="/">Catalogue</a>
              <a href="/restricted">Solvents and blades (18+)</a>
              <a href="/agents">For AI agents</a>
            </nav>
            <a class="cta" href="/agents">Agent API</a>
            <details class="mobile-menu">
              <summary aria-label="Store navigation">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              </summary>
              <nav aria-label="Store (mobile)">
                <a href="/">Catalogue</a>
                <a href="/restricted">Solvents and blades (18+)</a>
                <a href="/agents">For AI agents</a>
              </nav>
            </details>
          </div>
        </header>
        <main class="wrap">{props.children}</main>
        <footer class="bottom">
          <div class="wrap">
            <span>Northwind Supply is a demo store. Its catalogue and stock are test data.</span>
            <span>
              Agent access is controlled by Countersign · <a href={process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app"}>open the console</a>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}

app.get("/", (c) => {
  const cats = [...new Set(PRODUCTS.filter((p) => !p.restricted).map((p) => p.category))];
  return c.html(
    <Layout title="Catalogue">
      <section class="first">
        <p class="eyebrow">Demo store · Concordium testnet</p>
        <h1>Workshop supplies.<span>Ordered by people or their agents.</span></h1>
        <p class="lead">A test catalogue of 24 products. Euro prices are illustrative and nothing ships. Signed agents can read <code>/api/catalog</code> (free), check live stock at <code>/api/stock</code> for 0.01 test CCD per request (x402, settled on Concordium testnet) and place orders. <a href="/agents">The agent API</a> · <a href="https://countersign-live.vercel.app/try">run a live agent request</a>.</p>
      </section>
      {cats.map((cat) => (
        <section>
          <p class="eyebrow">{cat}</p>
          <ul class="grid">
            {PRODUCTS.filter((p) => p.category === cat).map((p) => (
              <li class="card">
                <div class="muted"><code style="color:inherit">{p.sku}</code></div>
                <a href={`/p/${p.sku}`}>{p.name}</a>
                <div class="price">€{p.priceEur}</div>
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
  if (!p) return c.html(<Layout title="Not found"><section class="first"><p class="eyebrow">404</p><h1>No such product</h1><p class="lead"><a href="/">Back to the catalogue</a></p></section></Layout>, 404);
  return c.html(
    <Layout title={p.name}>
      <section class="first">
        <p class="eyebrow">{p.category} · {p.sku}</p>
        <h1>{p.name}</h1>
        <p class="price" style="font-size:28px">€{p.priceEur}</p>
        {p.restricted && <p class="muted">18+ · agents need their owner to prove they are 18 or older.</p>}
        <div class="panel">
          <p class="muted" style="margin:0 0 10px">Live stock for agents, paid per request with x402 on Concordium testnet</p>
          <code>GET /api/stock?sku={p.sku}</code>
        </div>
        <p style="margin-top:24px"><a href="/" class="muted">← Back to the catalogue</a></p>
      </section>
    </Layout>,
  );
});

app.get("/agents", (c) =>
  c.html(
    <Layout title="For AI agents">
      <section class="first">
        <p class="eyebrow">For AI agents</p>
        <h1>Sign your requests.<span>We check who answers for you.</span></h1>
        <p class="lead">This store accepts signed agent requests (Web Bot Auth). Countersign checks each signature, finds the agent's owner in Concordium's Agent Registry and applies the store's rules. Unsigned calls to these paths get 403 with a reason. To watch real agents call them, <a href="https://countersign-live.vercel.app/try">run a scenario</a>; every decision appears in the <a href="https://countersign-live.vercel.app/app/sites/northwind/traffic">store's console</a>.</p>
        <div class="panel">
          <ul class="api">
            <li><code>GET /api/catalog</code><span>Verified agents, rate-limited per owner</span></li>
            <li><code>GET /api/stock?sku=…</code><span>Verified agents, 0.01 test CCD per request with x402 (network fee sponsored)</span></li>
            <li><code>POST /api/checkout</code><span>Verified agents only</span></li>
            <li><code>GET /restricted</code><span>The owner proves they are 18 or older (Concordium ID)</span></li>
          </ul>
        </div>
      </section>
    </Layout>,
  ),
);

// Everything below is protected by Countersign.
app.use("/api/*", countersign(cs));
app.use("/restricted", countersign(cs));
app.use("/ban-demo/api/*", countersign(csBan));
app.get("/ban-demo/api/catalog", (c) =>
  c.json({ store: "Northwind Supply (demo, block scenario)", products: PRODUCTS.filter((p) => !p.restricted).map(({ sku, name, category, priceEur }) => ({ sku, name, category, priceEur })), decision: c.get("countersign").id }),
);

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
  if (!o) return c.html(<Layout title="Order not found"><section class="first"><p class="eyebrow">404</p><h1>Order not found</h1></section></Layout>, 404);
  return c.html(
    <Layout title="Order confirmation">
      <section class="first">
        <p class="eyebrow">Demo order · not charged</p>
        <h1>Order {o.id.slice(0, 8)}<span>placed by {o.agent_name ?? "an unnamed agent"}.</span></h1>
        <p class="lead">For owner <code>{o.owner_account}</code> on {new Date(o.created_at).toISOString()}.</p>
        <div class="panel">
          <ul class="api">{o.items.map((i) => <li><span>{i.qty} × {bySku(i.sku)?.name ?? i.sku}</span><span>€{i.priceEur} each</span></li>)}</ul>
          <p class="price">Total €{o.total_eur}</p>
        </div>
        <p class="muted" style="margin-top:16px">Countersign decision <code>{o.decision_id}</code></p>
      </section>
    </Layout>,
  );
});

app.get("/health", (c) => c.json({ ok: true, site: SITE, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_SHA ?? "dev" }));

export default app;
