import { serve } from "@hono/node-server";
import app from "./app";
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3001) });
console.log(`store on :${process.env.PORT ?? 3001}`);
