import { callerIpHash } from "@/lib/ip";
import { DemoBusyError, demoAllowed, runScenario, SCENARIOS, type Scenario } from "@/lib/demo/runner";
import { assessRun } from "@/lib/demo/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Runs a Try it scenario against the live demo store and streams each step as NDJSON, then exactly one terminal
 * event: {type:"done", outcome, note} or {type:"error", message}. A client that sees the stream end without one
 * treats the run as interrupted.
 */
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
        // The terminal event always says how the run ended against what the scenario is meant to show.
        send({ type: "done", runId: r.runId, ms: Date.now() - started, decisions: r.steps.filter((s) => s.decisionId).length, ...assessRun(scenario, r.steps) });
      } catch (e) {
        send({ type: "error", message: (e as Error).message, busy: e instanceof DemoBusyError });
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
