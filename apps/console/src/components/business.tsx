import { explorerTx, shortAddr } from "@countersign/core/explorer";
import { OBSERVED_FEE, PILOT, PRICING } from "@/lib/business";
import type { AnchorEvidence, DecisionEvidence, PaymentEvidence, ProofEvidence } from "@/lib/evidence";
import { cx } from "./ui";

const Arrow = () => <span aria-hidden="true">→</span>;

/** Who pays what: operator, agent, sponsor. Demo prices and the measured testnet fee, both labelled. */
export function PricingBlock({ compact }: { compact?: boolean }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-3" data-reveal-group>
        {PRICING.rows.map((r) => (
          <div key={r.who} className="panel flex flex-col p-6" data-reveal>
            <p className="eyebrow !text-[10px]">{r.who}</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">{r.what}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]" data-reveal-group>
        <div className="panel p-6" data-reveal>
          <p className="eyebrow !text-[10px]">Demo prices</p>
          <ul className="mt-4 space-y-2">
            {PRICING.demoPrices.map(([w, p]) => (
              <li key={w} className="flex flex-wrap justify-between gap-x-4 gap-y-1 rounded-md border border-line-2 bg-canvas px-3 py-2 text-sm">
                <span className="text-ink-2">{w}</span>
                <span className="font-mono text-[12px] text-ink">{p}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{PRICING.demoNote}</p>
        </div>
        <div className="panel p-6" data-reveal>
          <p className="eyebrow !text-[10px]">Network fee, measured on testnet</p>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-3 font-mono">
            <span className="display text-3xl text-ink tabular" data-count={OBSERVED_FEE.sponsorCcdMin} data-decimals="2">
              {OBSERVED_FEE.sponsorCcdMin.slice(0, 4)}
            </span>
            <span className="text-sm text-muted">test CCD per transfer, paid by the sponsor · agent pays 0</span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">{PRICING.feeNote}</p>
          {!compact && (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {OBSERVED_FEE.txs.map(([l, h]) => (
                <a key={h} className="inline-flex min-h-6 items-center text-accent hover:underline" href={explorerTx(h)} target="_blank" rel="noreferrer">
                  {l} <Arrow />
                </a>
              ))}
            </p>
          )}
        </div>
      </div>
      {!compact && (
        <div className="panel p-6" data-reveal>
          <p className="eyebrow !text-[10px]">Before any production price: the cost gate</p>
          <ol className="mt-4 grid gap-3 text-sm text-ink-2 md:grid-cols-2">
            {PRICING.gate.map((g, i) => (
              <li key={g} className="flex gap-3">
                <span className="font-mono text-xs text-muted">{i + 1}</span>
                <span>{g}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** The first pilot: who, what it runs, what it measures, and how to ask for one. */
export function PilotBlock() {
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]" data-reveal-group>
      <div className="panel flex flex-col p-6 md:p-8" data-reveal>
        <p className="eyebrow !text-[10px]">Who it&rsquo;s for</p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink">{PILOT.who}</p>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          {PILOT.setup.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <div className="mt-6 flex flex-1 flex-wrap items-end gap-x-5 gap-y-2 text-sm">
          <a className="inline-flex min-h-6 items-center text-ink-2 hover:text-ink" href={PILOT.quickstart}>
            Hono quickstart <Arrow />
          </a>
          <a className="inline-flex min-h-6 items-center text-ink-2 hover:text-ink" href="/roadmap">
            Exit criteria <Arrow />
          </a>
        </div>
      </div>
      <div className="panel flex flex-col p-6 md:p-8" data-reveal>
        <p className="eyebrow !text-[10px]">What 30 days measure</p>
        <ol className="mt-4 space-y-2.5 text-sm text-ink-2">
          {PILOT.measures.map((m, i) => (
            <li key={m} className="flex gap-3">
              <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
              <span>{m}</span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="max-w-sm text-xs text-muted">{PILOT.contactNote}</p>
          <a href={PILOT.contact} className="inline-flex items-center gap-1 rounded-md bg-ink px-4 py-2 text-sm font-medium text-canvas hover:bg-white">
            Enquire about a pilot <Arrow />
          </a>
        </div>
      </div>
    </div>
  );
}

const ccd = (atomic: string) => (Number(atomic) / 1e6).toFixed(2);
const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

export function EvidenceCard({ eyebrow, title, children, links, tone = "ok", className }: { eyebrow: string; title: string; children?: React.ReactNode; links: Array<[string, string | undefined]>; tone?: "ok" | "bad" | "warn" | "accent"; className?: string }) {
  const dot = { ok: "bg-ok", bad: "bg-bad", warn: "bg-warn", accent: "bg-accent" }[tone];
  return (
    <div className={cx("panel flex min-w-0 flex-col p-5", className)} data-reveal>
      <p className="eyebrow flex items-center gap-2 !text-[10px]">
        <span aria-hidden="true" className={cx("inline-block h-1.5 w-1.5 rounded-full", dot)} />
        {eyebrow}
      </p>
      <p className="mt-3 font-medium text-ink">{title}</p>
      <div className="mt-2 flex-1 text-sm text-ink-2">{children}</div>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {links
          .filter((l): l is [string, string] => !!l[1])
          .map(([l, h]) => (
            <a key={l} className="inline-flex min-h-6 items-center text-accent hover:underline" href={h} {...(h.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
              {l} <Arrow />
            </a>
          ))}
      </p>
    </div>
  );
}

export function PaymentCard({ p, eyebrow, title, fallback }: { p: PaymentEvidence | null; eyebrow: string; title: string; fallback: string }) {
  return (
    <EvidenceCard
      eyebrow={eyebrow}
      title={title}
      tone="accent"
      links={p ? [["Receipt on CCDExplorer", explorerTx(p.tx)], ["Decision it paid for", p.decisionId ? `/app/sites/${p.site}/decisions/${p.decisionId}` : undefined]] : [["Run it", "/try"]]}
    >
      {p ? (
        <p className="font-mono text-[12px] leading-6">
          {ccd(p.amountAtomic)} {p.asset === "CCD" ? "test CCD" : p.asset} · {p.path ?? "paid request"}
          <br />
          from {p.payer ? shortAddr(p.payer) : "—"} to {shortAddr(p.payTo)}
          <br />
          <span className="text-muted">settled {when(p.settledAt)}</span>
        </p>
      ) : (
        <p className="text-muted">{fallback}</p>
      )}
    </EvidenceCard>
  );
}

export function DecisionCard({ d, eyebrow, title, tone, fallback }: { d: DecisionEvidence | null; eyebrow: string; title: string; tone: "ok" | "bad" | "warn"; fallback: string }) {
  return (
    <EvidenceCard eyebrow={eyebrow} title={title} tone={tone} links={d ? [["Full trace", `/app/sites/${d.site}/decisions/${d.id}`]] : [["Run it", "/compare"]]}>
      {d ? (
        <p className="font-mono text-[12px] leading-6">
          {d.agent ?? "Unknown caller"} · {d.path} → <span className={tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : "text-warn"}>{d.status}</span> {d.reason}
          <br />
          {d.owner && <>owner {shortAddr(d.owner)} · </>}
          <span className="text-muted">{when(d.at)}</span>
        </p>
      ) : (
        <p className="text-muted">{fallback}</p>
      )}
    </EvidenceCard>
  );
}

export function AnchorCard({ a }: { a: AnchorEvidence | null }) {
  return (
    <EvidenceCard
      eyebrow="Record"
      title="Decision record anchored on Concordium"
      links={[["Anchor transaction", a ? explorerTx(a.tx) : undefined], ["Recompute the chain now", `/app/sites/${a?.site ?? "northwind"}/record?verify=1`]]}
    >
      {a ? (
        <p className="font-mono text-[12px] leading-6">
          records #{a.fromSeq}–#{a.toSeq}
          <br />
          <span className="text-muted">anchored {when(a.at)}</span>
        </p>
      ) : (
        <p className="text-muted">No anchor recorded yet.</p>
      )}
    </EvidenceCard>
  );
}

export function ProofCard({ p }: { p: ProofEvidence | null }) {
  return (
    <EvidenceCard eyebrow="Concordium ID" title="Zero-knowledge age proof accepted" tone="ok" links={[["Prove your own", "/prove/northwind"]]}>
      {p ? (
        <p className="font-mono text-[12px] leading-6">
          {p.attribute === "ageOver18" ? "18 or older" : p.attribute}: yes · account {shortAddr(p.owner)}
          <br />
          <span className="text-muted">
            verified {when(p.verifiedAt)}, valid until {p.expiresAt.slice(0, 10)}
          </span>
        </p>
      ) : (
        <p className="text-muted">No proof recorded yet.</p>
      )}
    </EvidenceCard>
  );
}
