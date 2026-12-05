/**
 * The smallest useful Countersign integration: one protected endpoint in a Hono app (local mode).
 * Needs DATABASE_URL (migrated) and a site created with `pnpm site create my-api ...`.
 */
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import type { Decision } from "@countersign/core";
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const SITE = process.env.COUNTERSIGN_SITE ?? "my-api";
const PORT = Number(process.env.PORT ?? 8787);

const app = new Hono<{ Variables: { countersign: Decision } }>();

// Not protected: anyone can call it.
app.get("/", (c) => c.text(`Protected endpoint: GET /api/hello (site "${SITE}")\n`));

// Protected: every request under /api is checked before your handler runs.
app.use("/api/*", countersign(localCountersign(SITE)));
app.get("/api/hello", (c) => {
  const d = c.get("countersign");
  return c.json({ hello: d.agent?.name ?? "agent", owner: d.owner?.account ?? null, decision: d.id });
});

serve({ fetch: app.fetch, port: PORT }, () => console.log(`Listening on http://localhost:${PORT} (site "${SITE}")`));
