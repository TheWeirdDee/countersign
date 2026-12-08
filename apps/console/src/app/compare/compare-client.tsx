"use client";
import { useState } from "react";
import { isUnavailable, type StepResult } from "@/lib/demo/types";
import { reasonTitle } from "@/components/step";
import { Button, Card, Chip, Mono } from "@/components/ui";
import { DEMO_SITE } from "@/lib/site-url";

interface Row {
  who: "ada" | "evil";
  step?: StepResult;
  error?: string;
}

const WHO = { ada: "Ada's request", evil: "The impostor's request" } as const;

function Verdict({ allowed, text }: { allowed: boolean; text: string }) {
  return allowed ? <Chip tone="ok">Allowed</Chip> : <Chip tone="bad">{`Refused: ${text}`}</Chip>;
}

const UNAVAILABLE = "Registry temporarily unavailable";
const RETRY_NOTE = "Concordium didn't answer, so Countersign refused the request rather than guess (it fails closed). This is an outage, not a verdict on the agent. Try again shortly.";

/** Headline for one side. An outage is never shown as an allow or a refusal of that agent. */
function Outcome({ s, who, title, body }: { s: StepResult; who: string; title: string; body: string }) {
  const down = isUnavailable(s);
  return (
    <Card className="p-4">
      <p className={down ? "text-base font-semibold text-warn" : "text-base font-semibold"}>{down ? `${UNAVAILABLE}: ${who}` : title}</p>
      <p className="mt-1 text-sm text-ink-2">
        {down ? RETRY_NOTE : body}{" "}
        <span className="text-muted">
          HTTP {s.status}
          {s.retried ? " · after one automatic retry" : ""}
        </span>
      </p>
    </Card>
  );
}

export function CompareClient() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<null | "ada" | "evil" | "both">(null);

  async function both() {
    setBusy("both");
    await send("ada", true);
    await send("evil", true);
    setBusy(null);
  }

  async function send(who: "ada" | "evil", keepBusy = false) {
    if (!keepBusy) setBusy(who);
    try {
      const res = await fetch("/api/demo/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who }) });
      const j = (await res.json()) as { step?: StepResult; error?: string; retryAfter?: number };
      if (res.status === 429) setRows((r) => [{ who, error: `Give it ${j.retryAfter ?? 60} seconds — this demo runs on real testnet lookups.` }, ...r]);
      else setRows((r) => [{ who, step: j.step, error: j.error }, ...r]);
    } catch (e) {
      setRows((r) => [{ who, error: (e as Error).message }, ...r]);
    } finally {
      if (!keepBusy) setBusy(null);
    }
  }

  const last = (who: "ada" | "evil") => rows.find((r) => r.who === who && r.step?.status != null)?.step;
  const ada = last("ada");
  const evil = last("evil");

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button onClick={both} disabled={busy !== null}>
          {busy === "both" ? "Sending both…" : "Run both requests"}
        </Button>
        <Button variant="secondary" onClick={() => send("ada")} disabled={busy !== null}>
          {busy === "ada" ? "Sending…" : "Send Ada's request"}
        </Button>
        <Button variant="secondary" onClick={() => send("evil")} disabled={busy !== null}>
          {busy === "evil" ? "Sending…" : "Send the impostor's request"}
        </Button>
        <p role="status" aria-live="polite" className="self-center text-sm text-muted">
          {busy ? "Checking with Concordium…" : ""}
        </p>
      </div>

      {(ada || evil) && (
        <div className="mt-6 grid gap-3 md:grid-cols-2" aria-live="polite">
          {ada && (
            <Outcome
              s={ada}
              who="Ada's request"
              title={ada.status! < 400 ? "Ada allowed" : "Ada refused"}
              body={ada.status! < 400 ? "She signed with the key registered to her owner's account, so Countersign let her in." : `Countersign refused her: ${reasonTitle(ada.reason)}.`}
            />
          )}
          {evil && (
            <Outcome
              s={evil}
              who="the impostor's request"
              title={evil.status! >= 400 ? "Copied badge refused" : "Copied badge let in"}
              body={`${evil.baseline?.verdict === "allowed" ? "The badge lookup alone accepted it. " : ""}${evil.status! >= 400 ? `Countersign refused it: ${reasonTitle(evil.reason)}. The impostor named Ada's key but can't sign with it.` : "Countersign let it in."}`}
            />
          )}
        </div>
      )}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          <caption className="sr-only">The same requests judged by a badge lookup and by Countersign</caption>
          <thead>
            <tr className="text-left">
              <th scope="col" className="w-1/4 border-b border-line px-3 py-2 font-medium text-muted">Request</th>
              <th scope="col" className="w-3/8 border-b border-line px-3 py-2 font-semibold">Badge lookup only</th>
              <th scope="col" className="w-3/8 border-b border-line px-3 py-2 font-semibold">Countersign</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-8 text-center text-muted">
                  Send a request to see both verdicts.
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={rows.length - i} className="align-top">
                <th scope="row" className="border-b border-line-2 px-3 py-3 text-left font-medium">
                  {WHO[r.who]}
                  {r.step && <div className="mt-1 font-normal text-muted">{r.step.label}</div>}
                </th>
                {r.error || !r.step || r.step.status == null ? (
                  <td colSpan={2} className="border-b border-line-2 px-3 py-3 text-bad">
                    {r.error ?? r.step?.error ?? "No result"}
                  </td>
                ) : (
                  <>
                    <td className="border-b border-line-2 px-3 py-3">
                      {r.step.baseline && <Verdict allowed={r.step.baseline.verdict === "allowed"} text={r.step.baseline.detail} />}
                      {r.step.baseline && <p className="mt-1 text-muted"><Mono>{r.step.baseline.detail}</Mono></p>}
                    </td>
                    <td className="border-b border-line-2 px-3 py-3">
                      {r.step.status != null && (isUnavailable(r.step) ? <Chip tone="warn">{UNAVAILABLE}</Chip> : <Verdict allowed={r.step.status < 400} text={reasonTitle(r.step.reason)} />)}
                      <p className="mt-1 text-muted">
                        HTTP <span className="tabular">{r.step.status}</span>
                        {r.step.decisionId && (
                          <>
                            {" · "}
                            <a className="text-accent underline" href={`/app/sites/${DEMO_SITE}/decisions/${r.step.decisionId}`}>
                              see the checks
                            </a>
                          </>
                        )}
                      </p>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
