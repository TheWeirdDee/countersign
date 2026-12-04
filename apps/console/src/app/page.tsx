import { Suspense } from "react";
import { shortAddr } from "@countersign/core/explorer";
import { ActionChip, Card, LinkButton, OutcomeChip } from "@/components/ui";
import { getSite, listDecisions } from "@/lib/data";
import { DEMO_SITE } from "@/lib/site-url";
import { proofStrip } from "@/lib/results";

export const dynamic = "force-dynamic";

const STEPS = [
  { t: "Agent signs.", d: "Each request carries a Web Bot Auth signature from the agent's key." },
  { t: "Countersign traces it.", d: "Key → verified owner → registered agent → badge, on Concordium." },
  { t: "Your rule decides.", d: "Allow, charge, rate-limit or block — by owner, not by IP." },
];

async function LiveFeed() {
  try {
    const site = await getSite(DEMO_SITE);
    const rows = site ? await listDecisions(site.id, { limit: 5, sinceMinutes: 60 }) : [];
    if (!rows.length)
      return (
        <p className="px-4 py-6 text-sm text-muted">
          No agent requests in the last hour.{" "}
          <a className="text-accent underline" href="/try">
            Try a live check →
          </a>
        </p>
      );
    return (
      <ul>
        {rows.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2 border-b border-line-2 px-4 py-2 text-sm last:border-b-0">
            <time className="tabular text-muted" dateTime={d.receivedAt}>
              {new Date(d.receivedAt).toISOString().slice(11, 19)}
            </time>
            <a className="font-medium hover:underline" href={`/app/sites/${DEMO_SITE}/decisions/${d.id}`}>
              {d.agent?.name ?? (d.outcome === "unverified" ? "Unsigned caller" : "Unknown agent")}
            </a>
            {d.owner && <span className="text-muted">owner {shortAddr(d.owner.account)}</span>}
            <span className="font-mono text-xs text-muted">
              {d.request.method} {d.request.path}
            </span>
            <span className="ml-auto flex gap-1">
              <OutcomeChip outcome={d.outcome} reason={d.reason} />
              <ActionChip action={d.action} reason={d.reason} status={d.httpStatus} />
            </span>
          </li>
        ))}
      </ul>
    );
  } catch {
    return <p className="px-4 py-6 text-sm text-muted">Live feed is paused. Refresh to retry.</p>;
  }
}

export default function Home() {
  const proof = proofStrip();
  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="py-14 md:py-20">
        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-balance md:text-5xl">
          Stop blocking every AI agent. Allow the ones a verified person answers for.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-ink-2">
          Countersign checks the signature on each agent request, finds its owner in Concordium&rsquo;s Agent Registry, and applies your rule: allow it, charge per request,
          rate-limit the owner, or block the owner and every agent they run.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <LinkButton href="/try">Watch a live check</LinkButton>
          <LinkButton href="/docs" variant="secondary">
            Add Countersign to your site
          </LinkButton>
          <a href="/app/agents" className="px-2 py-2 text-sm font-medium text-accent hover:underline">
            Set up your agent →
          </a>
        </div>
      </section>

      <ol className="grid gap-4 md:grid-cols-3" aria-label="How it works">
        {STEPS.map((s, i) => (
          <li key={s.t}>
            <Card className="h-full p-5">
              <p className="text-sm font-medium text-muted tabular">{i + 1}</p>
              <p className="mt-1 font-semibold">{s.t}</p>
              <p className="mt-1 text-sm text-ink-2">{s.d}</p>
            </Card>
          </li>
        ))}
      </ol>

      {proof && (
        <p className="mt-6 rounded-md border border-line bg-surface px-4 py-3 text-sm text-ink-2 tabular">
          {proof} ·{" "}
          <a className="text-accent underline" href="https://github.com/TheWeirdDee/countersign/blob/main/RESULTS.md">
            how we measured
          </a>
        </p>
      )}

      <section aria-labelledby="feed" className="mt-12">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="feed" className="text-lg font-semibold">
            Live checks on the demo store
          </h2>
          <a className="text-sm text-accent hover:underline" href={`/app/sites/${DEMO_SITE}/traffic`}>
            All decisions →
          </a>
        </div>
        <Card>
          <Suspense fallback={<p className="px-4 py-6 text-sm text-muted">Loading live checks…</p>}>
            <LiveFeed />
          </Suspense>
        </Card>
      </section>
    </div>
  );
}
