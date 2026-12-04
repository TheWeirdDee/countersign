import { serve } from "@hono/node-server";
import app from "./app";
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3002) });
console.log(`agent-host on :${process.env.PORT ?? 3002}`);
