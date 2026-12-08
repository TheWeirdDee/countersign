import { REASONS } from "@countersign/core/reasons";
import { explorerTx, shortAddr } from "@countersign/core/explorer";
import type { StepResult } from "@/lib/demo/types";
import { ActionChip, Chip, Mono, OutcomeChip } from "./ui";
import { DEMO_SITE } from "@/lib/site-url";

export function reasonTitle(reason?: string) {
  if (!reason) return "";
  return (REASONS as Record<string, { title: string }>)[reason]?.title ?? reason;
}

/** One request as Countersign decided it. */
export function StepRow({ s }: { s: StepResult }) {
  // A model message with no request behind it (the planner's closing summary): not a decision.
  if (s.request === "—" && s.status == null && !s.decisionId)
    return (
      <li className="border-b border-line-2 bg-raised/40 px-4 py-3 last:border-b-0">
        <p className="text-xs text-muted">{s.agent}&rsquo;s summary (not a request, so not a decision)</p>
        <p className="mt-1 text-sm text-ink">{s.label.replace(/^Ada: /, "")}</p>
        <p className="mt-2 text-xs text-muted">
          Any euro amount is the demo order&rsquo;s value at the store&rsquo;s list prices: nothing is charged for goods. The only money that moved is the test CCD on the paid rows above, each with its transaction.
        </p>
      </li>
    );
  return (
    <li className="flex flex-col gap-1 border-b border-line-2 px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{s.agent}</span>
        <Mono className="text-muted">{s.request}</Mono>
        {s.status != null && <span className="tabular text-sm text-muted">→ {s.status}</span>}
        <span className="ml-auto flex flex-wrap gap-1">
          {s.outcome && <OutcomeChip outcome={s.outcome} reason={s.reason} />}
          {s.status != null && s.action && s.reason && <ActionChip action={s.action} reason={s.reason} status={s.status} />}
          {s.error && <Chip tone="warn">Didn&rsquo;t run</Chip>}
        </span>
      </div>
      <p className="text-sm text-ink-2">
        {s.label}
        {s.reason && s.reason !== "ok" && <> · {reasonTitle(s.reason)}</>}
        {s.owner && <> · owner <Mono>{shortAddr(s.owner)}</Mono></>}
        {s.ms > 0 && <span className="tabular text-muted"> · {s.ms} ms round trip</span>}
      </p>
      {s.payment?.transaction && (
        <ol className="mt-1 grid gap-1.5 text-sm sm:grid-cols-3">
          <li className="rounded-md border border-line-2 bg-canvas/60 px-3 py-2">
            <span className="text-xs text-muted">1 · Asked to pay</span>
            <span className="block">
              <span className="tabular">402</span>: {s.payment.amount} {s.payment.asset}
              {s.payment.payTo && <> to <Mono>{shortAddr(s.payment.payTo)}</Mono></>}
            </span>
          </li>
          <li className="rounded-md border border-line-2 bg-canvas/60 px-3 py-2">
            <span className="text-xs text-muted">2 · Paid, fee sponsored</span>
            <span className="block">
              {s.payment.payer ? <>From <Mono>{shortAddr(s.payment.payer)}</Mono>; </> : null}
              <a className="text-accent underline" href={explorerTx(s.payment.transaction)} target="_blank" rel="noreferrer">
                transaction
              </a>
            </span>
          </li>
          <li className="rounded-md border border-line-2 bg-canvas/60 px-3 py-2">
            <span className="text-xs text-muted">3 · Retried with proof of payment</span>
            <span className="block">
              <span className="tabular">{s.status ?? "—"}</span>
              {s.status === 200 ? ": allowed" : ""}
            </span>
          </li>
        </ol>
      )}
      {s.proofUrl && (
        <p className="text-sm">
          <a className="font-medium text-accent underline" href={s.proofUrl} target="_blank" rel="noreferrer">
            Prove it with the owner account&rsquo;s Browser Wallet
          </a>{" "}
          <span className="text-muted">(opens in a new tab; then run this scenario again)</span>
        </p>
      )}
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      {(s.decisionId || s.orderUrl) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {s.decisionId && (
            <a className="text-accent underline" href={`/app/sites/${s.site ?? DEMO_SITE}/decisions/${s.decisionId}`}>
              Full trace for decision {s.decisionId.slice(0, 8)}
            </a>
          )}
          {s.orderUrl && (
            <a className="text-accent underline" href={s.orderUrl} target="_blank" rel="noreferrer">
              The demo order it created
            </a>
          )}
        </p>
      )}
    </li>
  );
}
