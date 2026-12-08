import { neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import pg from "pg";
import ws from "ws";

/**
 * Two transports, one API. Neon databases (host ending in neon.tech, or DATABASE_DRIVER=neon) go through Neon's
 * serverless driver over WebSockets, which is what the Vercel deployment uses. Any other PostgreSQL 14+ (local,
 * Docker, a managed server) goes through node-postgres over plain TCP. DATABASE_DRIVER=pg|neon overrides the guess.
 */
export type Driver = "neon" | "pg";
export function driverFor(url: string, override = process.env.DATABASE_DRIVER): Driver {
  if (override === "neon" || override === "pg") return override;
  try {
    return new URL(url).hostname.endsWith(".neon.tech") ? "neon" : "pg";
  } catch {
    return "pg";
  }
}

if (typeof WebSocket === "undefined" || process.env.NEON_USE_WS_PACKAGE === "1") neonConfig.webSocketConstructor = ws as never;
else neonConfig.webSocketConstructor = WebSocket as never;

export interface PoolClient {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }>;
  release(): void;
}
export interface Pool {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }>;
  connect(): Promise<PoolClient>;
  end(): Promise<void>;
}

let pool: Pool | undefined;
export function db(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  pool ??= (driverFor(url) === "neon" ? new NeonPool({ connectionString: url, max: 5 }) : new pg.Pool({ connectionString: url, max: 5 })) as unknown as Pool;
  return pool;
}

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await db().query(text, params);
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
export { explainDbError } from "./explain";
