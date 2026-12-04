import { q1 } from "@countersign/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let db = false;
  try {
    db = !!(await q1("select 1 as ok"));
  } catch {}
  return Response.json(
    { ok: db, db, network: "concordium-testnet", commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev", ms: Date.now() - started },
    { status: db ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
