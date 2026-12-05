import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CHECK_LABELS, CHECK_ORDER, plainSentence, type Check } from "@countersign/core";
import { explorerAccount, explorerTx, registryAgentUrl, shortAddr } from "@countersign/core/explorer";
import { REASONS, REASON_DOC_BASE } from "@countersign/core/reasons";
import { siteAccess } from "@/lib/auth";
import { getDecision } from "@/lib/data";
import { ActionChip, Card, Chip, Mono, OutcomeChip } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Decision", robots: { index: false } };

const SOURCE: Record<Check["source"], string> = {
  local: "checked here",
  mcp: "Concordium Agent Registry (MCP)",
  grpc: "Concordium node (gRPC)",
  cache: "cache",
  directory: "agent's key directory",
  card: "Agent Card",
};

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-line-2 py-2 last:border-b-0 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm text-muted">{k}</dt>
      <dd className="text-sm break-anywhere">{children}</dd>
    </div>
  );
}

function ext(href: string, label: React.ReactNode) {
  return (
    <a className="text-accent underline" href={href} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

export default async function DecisionPage({ params }: { params: Promise<{ site: string; id: string }> }) {
  const { site, id } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  const d = await getDecision(a.site.id, id);
  if (!d) notFound();

  const byStep = new Map(d.checks.map((c) => [c.step, c]));
  const reason = (REASONS as Record<string, { title: string; detail: string }>)[d.reason];

  return (
    <article>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="display text-2xl md:text-3xl">
          {d.request.method} <span className="font-mono text-lg">{d.request.path}</span>
        </h1>
        <OutcomeChip outcome={d.outcome} reason={d.reason} />
        <ActionChip action={d.action} reason={d.reason} status={d.httpStatus} />
        {d.stale && <Chip tone="warn">From cache (Concordium unreachable)</Chip>}
      </div>
      <p className="mt-1 text-sm text-muted tabular">
        <time dateTime={d.receivedAt}>{new Date(d.receivedAt).toUTCString()}</time> · HTTP {d.httpStatus} · checked in {d.totalMs} ms · decision <Mono>{d.id}</Mono>
      </p>

      <p className="mt-5 max-w-3xl text-lg leading-relaxed">{plainSentence(d)}</p>
      <dl className="mt-5 grid gap-3 md:grid-cols-3">
        <Card className="p-4">
          <dt className="text-xs text-muted">What happened</dt>
          <dd className="mt-1 font-medium">
            {d.httpStatus < 400 ? (d.action === "charge" ? "Allowed after payment" : "Allowed") : d.httpStatus === 402 ? "Asked to pay" : d.httpStatus === 429 ? "Slowed down (rate limit)" : "Refused"}{" "}
            <span className="text-sm font-normal text-muted">HTTP {d.httpStatus}</span>
          </dd>
        </Card>
        <Card className="p-4">
          <dt className="text-xs text-muted">Why</dt>
          <dd className="mt-1 font-medium">{d.reason === "ok" ? (d.owner ? "Signature valid and the owner is verified on Concordium" : "Passed the site default") : (reason?.title ?? d.reason)}</dd>
        </Card>
        <Card className="p-4">
          <dt className="text-xs text-muted">Rule that applied</dt>
          <dd className="mt-1 font-medium">{d.ruleName ?? (d.outcome === "invalid" ? "None: a check failed before rules ran" : "Site default")}</dd>
        </Card>
      </dl>
      <p className="mt-6 text-xs uppercase tracking-wide text-muted">Protocol detail</p>

      <section aria-labelledby="checks" className="mt-8">
        <h2 id="checks" className="mb-2 text-lg font-semibold">
          Checks
        </h2>
        <Card>
          <ol>
            {CHECK_ORDER.map((step, i) => {
              const c = byStep.get(step);
              return (
                <li key={step} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line-2 px-4 py-3 last:border-b-0">
                  <span className="w-5 text-sm text-muted tabular">{i + 1}</span>
                  <span className="min-w-48 font-medium">{CHECK_LABELS[step]}</span>
                  {c ? <Chip tone={c.ok ? "ok" : "bad"}>{c.ok ? "Passed" : "Failed"}</Chip> : <Chip tone="info">Not reached</Chip>}
                  {c && (
                    <span className="text-sm text-muted tabular">
                      {SOURCE[c.source]} · {c.ms} ms
                    </span>
                  )}
                  {c?.detail && <p className="w-full pl-8 text-sm text-ink-2 break-anywhere">{c.detail}</p>}
                </li>
              );
            })}
          </ol>
        </Card>
        {d.reason !== "ok" && reason && (
          <p className="mt-3 text-sm text-ink-2">
            Reason <Mono>{d.reason}</Mono>: {reason.title}. {ext(`${REASON_DOC_BASE}#${d.reason}`, "What this means")}
          </p>
        )}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="who">
          <h2 id="who" className="mb-2 text-lg font-semibold">
            Who
          </h2>
          <Card className="px-4">
            <dl>
              <Row k="Owner account">{d.owner ? ext(explorerAccount(d.owner.account), <Mono>{d.owner.account}</Mono>) : <span className="text-muted">Not established</span>}</Row>
              <Row k="Agent">
                {d.agent ? (
                  <>
                    {d.agent.name ?? "Unnamed agent"} · {ext(registryAgentUrl(d.agent.tokenAddress), <Mono>{d.agent.tokenAddress}</Mono>)}
                  </>
                ) : (
                  <span className="text-muted">Not established</span>
                )}
              </Row>
              {d.agent && <Row k="Agent Card">{ext(d.agent.agentUri, d.agent.agentUri)} · SHA-256 <Mono>{d.agent.cardSha256.slice(0, 16)}…</Mono></Row>}
              {d.agent?.agentWallet && <Row k="Agent wallet">{ext(explorerAccount(d.agent.agentWallet), <Mono>{d.agent.agentWallet}</Mono>)}</Row>}
              {d.ban && <Row k="Owner blocked">{d.ban.reason}</Row>}
              <Row k="Rule">{d.ruleName ?? <span className="text-muted">Site default</span>}</Row>
            </dl>
          </Card>
        </section>

        <section aria-labelledby="sig">
          <h2 id="sig" className="mb-2 text-lg font-semibold">
            Signature
          </h2>
          <Card className="px-4">
            {d.signature ? (
              <dl>
                <Row k="Signature-Agent">{ext(d.signature.signatureAgent, <Mono>{d.signature.signatureAgent}</Mono>)}</Row>
                <Row k="Key id">
                  <Mono>{d.signature.keyid}</Mono>
                </Row>
                <Row k="Valid">
                  <span className="tabular">
                    {new Date(d.signature.created * 1000).toISOString().slice(11, 19)} → {new Date(d.signature.expires * 1000).toISOString().slice(11, 19)} UTC (
                    {d.signature.expires - d.signature.created} s)
                  </span>
                </Row>
                <Row k="Nonce">
                  <Mono>{d.signature.nonce.slice(0, 24)}…</Mono>
                </Row>
              </dl>
            ) : (
              <p className="py-3 text-sm text-muted">{d.reason === "unsigned" ? "The request wasn't signed." : "The signature couldn't be read."}</p>
            )}
          </Card>
        </section>
      </div>

      {d.payment && (
        <section aria-labelledby="pay" className="mt-8">
          <h2 id="pay" className="mb-2 text-lg font-semibold">
            Payment
          </h2>
          <Card className="px-4">
            <dl>
              <Row k="Amount">
                <span className="tabular">
                  {d.payment.amount} {d.payment.asset}
                </span>{" "}
                to {ext(explorerAccount(d.payment.payTo), <Mono>{shortAddr(d.payment.payTo)}</Mono>)}
              </Row>
              <Row k="Status">{d.payment.status}</Row>
              {d.payment.payer && (
                <Row k="Paid by">
                  {ext(explorerAccount(d.payment.payer), <Mono>{d.payment.payer}</Mono>)}{" "}
                  {d.payment.walletMatch === true ? <Chip tone="ok">Agent&rsquo;s registered wallet</Chip> : d.payment.walletMatch === false ? <Chip tone="bad">Not the agent&rsquo;s wallet</Chip> : null}
                </Row>
              )}
              {d.payment.tx && <Row k="Transaction">{ext(explorerTx(d.payment.tx), <Mono>{d.payment.tx}</Mono>)}</Row>}
            </dl>
          </Card>
        </section>
      )}

      <section aria-labelledby="rec" className="mt-8">
        <h2 id="rec" className="mb-2 text-lg font-semibold">
          Record
        </h2>
        <Card className="px-4">
          <dl>
            <Row k="Position">
              <span className="tabular">#{d.seq}</span> in this site&rsquo;s hash chain
            </Row>
            <Row k="Record hash">
              <Mono>{d.recordHash}</Mono>
            </Row>
            <Row k="Previous hash">
              <Mono>{d.prevHash}</Mono>
            </Row>
          </dl>
        </Card>
        {d.rawSignatureHeaders && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-accent">Raw signature headers (signature bytes shortened)</summary>
            <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-md border border-line bg-surface p-3 text-xs">{Object.entries(d.rawSignatureHeaders).map(([k, v]) => `${k}: ${v}`).join("\n")}</pre>
          </details>
        )}
        <p className="mt-3 text-sm">
          <a className="text-accent underline" href={`/api/v1/sites/${site}/decisions/${d.id}`}>
            Download this decision as JSON
          </a>
        </p>
      </section>
    </article>
  );
}
