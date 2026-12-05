import { Hono } from "hono";
import { buildDirectoryResponse, DIRECTORY_PATH } from "@countersign/core";
import { agentFor, agentKey, AGENT_NAMES } from "./agents";
import { CARDS } from "./cards/index";
import { mountQuote } from "./quote";

export const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  c.header("x-content-type-options", "nosniff");
});

app.get("*", async (c, next) => {
  const url = new URL(c.req.url);
  const host = c.req.header("x-forwarded-host") ?? url.host;
  const target = agentFor(host, url.pathname);
  if (!target) return next();
  const { name, rest } = target;
  if (rest === DIRECTORY_PATH) {
    const key = agentKey(name);
    if (!key) return c.json({ error: `${name} has no key configured` }, 404);
    const authority = url.pathname.startsWith("/agents/") ? host : host;
    const d = await buildDirectoryResponse([key], authority);
    return new Response(d.body, { status: 200, headers: d.headers });
  }
  if (rest === "/.well-known/agent-card.json") {
    const card = CARDS[name];
    if (!card) return c.json({ error: `${name} has no Agent Card yet` }, 404);
    // Exact bytes: no re-serialisation, no transforms (the hash is pinned on-chain).
    return new Response(card, { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=300, no-transform" } });
  }
  return next();
});

mountQuote(app);

app.get("/", (c) =>
  c.json({
    service: "Countersign demo agent host (Concordium testnet)",
    agents: AGENT_NAMES.map((n) => ({ name: n, keyConfigured: !!agentKey(n), cardPublished: !!CARDS[n] })),
  }),
);
app.get("/health", (c) => c.json({ ok: true }));

export default app;
