import { neonConfig, Pool, type PoolClient } from "@neondatabase/serverless";
import ws from "ws";

if (typeof WebSocket === "undefined" || process.env.NEON_USE_WS_PACKAGE === "1") neonConfig.webSocketConstructor = ws as never;
else neonConfig.webSocketConstructor = WebSocket as never;

let pool: Pool | undefined;
export function db(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  pool ??= new Pool({ connectionString: url, max: 5 });
  return pool;
}

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await db().query(text, params as never[]);
  return r.rows as T[];
}
export async function q1<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(text, params))[0];
}

/** Run fn in a transaction; rolls back on throw. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export type { PoolClient };
