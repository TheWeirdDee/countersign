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
        <p className="text-sm">
          Paid {s.payment.amount} {s.payment.asset}
          {s.payment.payer && <> from <Mono>{shortAddr(s.payment.payer)}</Mono></>} ·{" "}
          <a className="text-accent underline" href={explorerTx(s.payment.transaction)} target="_blank" rel="noreferrer">
            transaction on CCDExplorer
          </a>
        </p>
      )}
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      {s.decisionId && (
        <a className="text-sm text-accent underline" href={`/app/sites/${DEMO_SITE}/decisions/${s.decisionId}`}>
          Full trace for decision {s.decisionId.slice(0, 8)}
        </a>
      )}
    </li>
  );
}
