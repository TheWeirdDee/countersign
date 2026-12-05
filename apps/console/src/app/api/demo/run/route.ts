import { callerIpHash } from "@/lib/ip";
import { demoAllowed, runScenario, SCENARIOS, type Scenario } from "@/lib/demo/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Runs a Try it scenario against the live demo store and streams each step as NDJSON. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { scenario?: string; goal?: string };
  const scenario = body.scenario as Scenario;
  if (!scenario || !(scenario in SCENARIOS)) return Response.json({ error: "Unknown scenario" }, { status: 400 });
  const ip = await callerIpHash();
  if (!(await demoAllowed(ip))) return Response.json({ error: "rate_limited", retryAfter: 60 }, { status: 429, headers: { "retry-after": "60" } });
  const enc = new TextEncoder();
  const started = Date.now();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (o: unknown) => ctl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        const r = await runScenario(scenario, ip, (step) => send({ type: "step", step }), typeof body.goal === "string" ? body.goal : undefined);
        send({ type: "done", runId: r.runId, ms: Date.now() - started, decisions: r.steps.filter((s) => s.decisionId).length });
      } catch (e) {
        send({ type: "error", message: (e as Error).message });
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
