import { callerIpHash } from "@/lib/ip";
import { resetDemo } from "@/lib/demo/runner";
import { BAN_SITE } from "@/lib/site-url";
import { q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lifts demo bans and clears rate buckets. One reset per minute per caller. */
export async function POST() {
  const ip = await callerIpHash();
  const recent = await q1<{ s: number }>(
    "select extract(epoch from now() - max(started_at))::int as s from demo_runs where scenario = 'reset' and ip_hash is not distinct from $1",
    [ip],
  );
  if (recent?.s != null && recent.s < 60) {
    const wait = 60 - recent.s;
    return Response.json({ error: "rate_limited", retryAfter: wait }, { status: 429, headers: { "retry-after": String(wait) } });
  }
  await resetDemo();
  await resetDemo(BAN_SITE).catch(() => {});
  await q("insert into demo_runs (id, scenario, ip_hash, status, finished_at) values ($1, 'reset', $2, 'done', now())", [uuidv7(), ip]);
  return Response.json({ ok: true });
}
