"use client";
import { useState } from "react";
import { DEFAULT_GOAL, SCENARIOS, type RunOutcome, type Scenario, type StepResult } from "@/lib/demo/types";
import { StepRow } from "@/components/step";
import { Button, Card, Empty } from "@/components/ui";

// "done" is only a run that showed what the scenario is meant to show; "warn" finished but didn't (an outage or
// other answers); "error" stopped before the end.
type Status = { kind: "idle" } | { kind: "running"; scenario: Scenario } | { kind: "done"; text: string } | { kind: "warn"; text: string; unavailable: boolean } | { kind: "error"; text: string };

export function TryClient() {
  const [steps, setSteps] = useState<StepResult[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [resetMsg, setResetMsg] = useState("");
  const [goal, setGoal] = useState(DEFAULT_GOAL);
  const [ran, setRan] = useState<Scenario | null>(null);

  async function run(scenario: Scenario) {
    setSteps([]);
    setRan(scenario);
    setStatus({ kind: "running", scenario });
    const got: StepResult[] = [];
    // A partial run: say exactly what completed (its decisions and receipts stay below) and what retrying does.
    const unfinished = (why?: string) => {
      const done = got.filter((s) => s.status != null).length;
      const paid = got.filter((s) => s.payment?.transaction).length;
      const kept = done ? `${done} request${done === 1 ? "" : "s"} finished before it stopped; ${done === 1 ? "its decision is" : "their decisions are"} below${paid ? `, with ${paid} settled payment${paid === 1 ? "" : "s"} and ${paid === 1 ? "its" : "their"} transaction` : ""}.` : "No request had finished yet.";
      const retry: Record<Scenario, string> = {
        compare: "Running it again sends two new requests.",
        pay: paid ? "Settled payments are final; running it again makes new payments." : "No payment settled, so running it again is safe.",
        ban: "The scenario lifts its block on its own isolated site; you can run it again.",
        plan: "Orders already placed stay placed; asking again starts a new shopping run.",
        age: "Running it again sends one new request.",
      };
      return `This run stopped before the end${why ? ` (${why})` : ""}. ${kept} ${retry[scenario]}`;
    };
    try {
      const res = await fetch("/api/demo/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scenario, goal: scenario === "plan" ? goal : undefined }) });
      if (res.status === 429) {
        const j = (await res.json().catch(() => ({}))) as { retryAfter?: number };
        setStatus({ kind: "error", text: `Give it ${j.retryAfter ?? 60} seconds — this demo runs on real testnet transactions.` });
        return;
      }
      if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let terminal = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const msg = JSON.parse(line) as { type: string; step?: StepResult; ms?: number; decisions?: number; message?: string; busy?: boolean; outcome?: RunOutcome; note?: string };
          if (msg.type === "step" && msg.step) {
            got.push(msg.step);
            setSteps((s) => [...s, msg.step!]);
          }
          if (msg.type === "done") {
            terminal = true;
            const secs = `${((msg.ms ?? 0) / 1000).toFixed(1)} s`;
            if (msg.outcome === "as_expected") setStatus({ kind: "done", text: `Done in ${secs}.` });
            else if (msg.outcome === "unavailable") setStatus({ kind: "warn", unavailable: true, text: `Registry temporarily unavailable. ${msg.note ?? ""}` });
            else setStatus({ kind: "warn", unavailable: false, text: `Finished in ${secs} with unexpected results. ${msg.note ?? ""}` });
          }
          if (msg.type === "error") {
            terminal = true;
            setStatus({ kind: "error", text: msg.busy ? (msg.message ?? "Busy; try again shortly.") : unfinished(msg.message) });
          }
        }
      }
      // The connection closed without a terminal event: the run was cut off, not finished.
      if (!terminal) setStatus({ kind: "error", text: unfinished("the connection closed before the run reported its end") });
    } catch (e) {
      setStatus({ kind: "error", text: unfinished((e as Error).message) });
    }
  }

  async function reset() {
    setResetMsg("Resetting…");
    const res = await fetch("/api/demo/reset", { method: "POST" });
    const j = (await res.json().catch(() => ({}))) as { retryAfter?: number };
    setResetMsg(res.ok ? "Demo reset: blocks lifted and rate limits cleared. The decision record is kept." : res.status === 429 ? `Give it ${j.retryAfter ?? 60} seconds before resetting again.` : "Reset didn't work. Try again shortly.");
  }

  const running = status.kind === "running";
  const decided = steps.filter((x) => x.decisionId).length;
  const counted = `${decided} decision${decided === 1 ? "" : "s"}`;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(SCENARIOS) as Scenario[]).map((k) => (
          <Card key={k} className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{SCENARIOS[k].title}</h2>
              {SCENARIOS[k].note && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent">{SCENARIOS[k].note}</span>}
            </div>
            <p className="flex-1 text-sm text-ink-2">{SCENARIOS[k].blurb}</p>
            {k === "plan" && (
              <label className="flex flex-col gap-1 text-sm">
                Ada&rsquo;s goal
                <textarea value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={300} rows={3} className="rounded-md border border-line bg-surface p-2 text-sm" />
              </label>
            )}
            <Button onClick={() => run(k)} disabled={running} aria-describedby="run-status">
              {running && status.scenario === k ? (
                <>
                  <span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Running…
                </>
              ) : (
                SCENARIOS[k].action
              )}
            </Button>
            {ran === k && status.kind !== "idle" && !running && (
              <a href="#stream" className={`text-xs ${status.kind === "error" ? "text-bad" : status.kind === "warn" ? "text-warn" : "text-accent"} hover:underline`}>
                {status.kind === "error"
                  ? "Didn't finish, see below ↓"
                  : status.kind === "warn"
                    ? status.unavailable
                      ? "Registry temporarily unavailable, see below ↓"
                      : "Unexpected results, see below ↓"
                    : `Done: ${counted} below ↓`}
              </a>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={reset} disabled={running}>
          Reset demo
        </Button>
        <p role="status" className="text-sm text-muted">
          {resetMsg}
        </p>
      </div>

      <section aria-labelledby="stream" className="mt-8">
        <h2 id="stream" className="mb-2 scroll-mt-20 text-lg font-semibold">
          {ran ? `Decisions: ${SCENARIOS[ran].title}` : "Decisions"}
        </h2>
        <p id="run-status" role="status" aria-live="polite" className={status.kind === "error" ? "mb-3 text-sm text-bad" : status.kind === "warn" ? "mb-3 text-sm text-warn" : "mb-3 text-sm text-muted"}>
          {status.kind === "running" ? "Checking with Concordium…" : status.kind === "idle" ? "" : status.kind === "done" ? `${status.text} ${counted} recorded; each links to its full trace.` : status.text}
        </p>
        {steps.length ? (
          <Card>
            <ol>
              {steps.map((s, i) => (
                <StepRow key={i} s={s} />
              ))}
            </ol>
          </Card>
        ) : (
          <Empty>Run a scenario. Each step is a real signed request to the demo store, checked against Concordium testnet.</Empty>
        )}
      </section>
    </>
  );
}
