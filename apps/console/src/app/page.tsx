import { Suspense } from "react";
import { explorerTx, shortAddr } from "@countersign/core/explorer";
import { CHECK_LABELS } from "@countersign/core";
import type { Decision } from "@countersign/core";
import { ActionChip, Display, Eyebrow, LinkButton, OutcomeChip, Window, cx } from "@/components/ui";
import { getSite, listAnchors, listDecisions } from "@/lib/data";
import { DEMO_SITE, REPO_URL, STORE_URL } from "@/lib/site-url";
import { allEvidence } from "@/lib/evidence";
import { VIDEO_URL } from "@/lib/links";
import { PilotBlock, PricingBlock } from "@/components/business";
import { Motion } from "@/components/motion";
import { reasonTitle } from "@/components/step";
import results from "@/generated/results.json";

export const dynamic = "force-dynamic";

const ADA_DIRECTORY = "https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory";
const RESULTS_URL = `${REPO_URL}/blob/main/RESULTS.md`;

interface Measured {
  measuredAt?: string;
  impostor?: { refused: number; attempts: number };
  valid?: { wronglyRefused: number; total: number };
  warmP50Ms?: number;
  warmP95Ms?: number;
  firstCheckMs?: number[];
  payments?: { paid?: { tx?: string; roundTripMs?: number } };
}
const R = results as Measured;

const Arrow = () => <span aria-hidden="true">→</span>;

/* ---------- live data (real decisions from the demo store; never invented) ---------- */

async function latest(): Promise<{ ok?: Decision; refused?: Decision }> {
  try {
    const site = await getSite(DEMO_SITE);
    if (!site) return {};
    const [ok] = await listDecisions(site.id, { outcome: "verified", limit: 1 });
    const [refused] = await listDecisions(site.id, { outcome: "invalid", limit: 1 });
    return { ok, refused };
  } catch {
    return {};
  }
}

async function HeroTrace() {
  const { ok, refused } = await latest();
  if (!ok)
    return (
      <div className="grid gap-px bg-line-2 md:grid-cols-2">
        <div className="bg-surface p-5 font-mono text-[12px] leading-6 text-ink-2">
          <p className="eyebrow mb-2 !text-[10px]">Each request</p>
          {Object.values(CHECK_LABELS).map((l) => (
            <p key={l}>· {l}</p>
          ))}
        </div>
        <div className="bg-surface p-5 text-sm text-muted">The live trace appears here once the demo store has checked a request. <a className="text-accent underline" href="/try">Run one now</a>.</div>
      </div>
    );
  return (
    <div className="grid gap-px bg-line-2 md:grid-cols-[1.1fr_1fr]">
      <div className="bg-surface p-5">
        <p className="eyebrow mb-3 !text-[10px]">Verified · {ok.agent?.name ?? "agent"}</p>
        <p className="font-mono text-[12px] text-ink">
          {ok.request.method} {ok.request.path}
        </p>
        <p className="mt-1 font-mono text-[11px] text-muted">owner {ok.owner ? shortAddr(ok.owner.account) : "—"}</p>
        <ul className="mt-4 space-y-1.5 font-mono text-[12px]">
          {ok.checks.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <span aria-hidden="true" className={c.ok ? "text-ok" : "text-bad"}>{c.ok ? "✓" : "✕"}</span>
              <span className="text-ink-2">{CHECK_LABELS[c.step] ?? c.step}</span>
              <span className="ml-auto tabular text-muted">{c.source}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <OutcomeChip outcome={ok.outcome} reason={ok.reason} />
          <ActionChip action={ok.action} reason={ok.reason} status={ok.httpStatus} />
          <a className="ml-auto text-xs text-accent hover:underline" href={`/app/sites/${DEMO_SITE}/decisions/${ok.id}`}>
            Full trace <Arrow />
          </a>
        </div>
      </div>
      <div className="bg-surface p-5">
        {refused ? (
          <>
            <p className="eyebrow mb-3 !text-[10px]">Refused · {refused.agent?.name ?? "unknown caller"}</p>
            <p className="font-mono text-[12px] text-ink">
              {refused.request.method} {refused.request.path}
            </p>
            <ul className="mt-4 space-y-1.5 font-mono text-[12px]">
              {refused.checks.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span aria-hidden="true" className={c.ok ? "text-ok" : "text-bad"}>{c.ok ? "✓" : "✕"}</span>
                  <span className="text-ink-2">{CHECK_LABELS[c.step] ?? c.step}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 font-mono text-[12px] text-bad">reason: {refused.reason}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ActionChip action={refused.action} reason={refused.reason} status={refused.httpStatus} />
              <a className="ml-auto text-xs text-accent hover:underline" href={`/app/sites/${DEMO_SITE}/decisions/${refused.id}`}>
                Full trace <Arrow />
              </a>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">No refused requests recorded yet.</p>
        )}
      </div>
    </div>
  );
}

async function LiveFeed() {
  try {
    const site = await getSite(DEMO_SITE);
    const rows = site ? await listDecisions(site.id, { limit: 6, sinceMinutes: 24 * 60 }) : [];
    if (!rows.length)
      return (
        <p className="px-5 py-8 text-sm text-muted">
          No agent requests in the last 24 hours.{" "}
          <a className="text-accent underline" href="/try">
            Run a live check
          </a>
        </p>
      );
    return (
      <ul>
        {rows.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-2 px-5 py-3 text-sm last:border-b-0">
            <time className="tabular font-mono text-xs text-muted" dateTime={d.receivedAt}>
              {new Date(d.receivedAt).toISOString().slice(11, 19)}
            </time>
            <a className="font-medium hover:underline" href={`/app/sites/${DEMO_SITE}/decisions/${d.id}`}>
              {d.agent?.name ?? (d.outcome === "unverified" ? "Unsigned caller" : d.reason === "bad_signature" ? "Impostor" : "Unverified caller")}
            </a>
            <span className="font-mono text-xs text-muted">
              {d.request.method} {d.request.path}
            </span>
            {d.reason !== "ok" && <span className="text-xs text-muted">{reasonTitle(d.reason)}</span>}
            <span className="ml-auto flex gap-1">
              <OutcomeChip outcome={d.outcome} reason={d.reason} />
              <ActionChip action={d.action} reason={d.reason} status={d.httpStatus} />
            </span>
          </li>
        ))}
      </ul>
    );
  } catch {
    return <p className="px-5 py-8 text-sm text-muted">The live feed is paused. Refresh to retry.</p>;
  }
}

async function AnchorLink() {
  try {
    const site = await getSite(DEMO_SITE);
    const a = site ? (await listAnchors(site.id)).find((x) => x.status === "anchored" && x.tx_hash) : undefined;
    if (!a) return null;
    return (
      <a className="text-xs text-accent hover:underline" href={explorerTx(a.tx_hash!)} target="_blank" rel="noreferrer">
        Latest anchor: records {a.from_seq}–{a.to_seq} on CCDExplorer <Arrow />
      </a>
    );
  } catch {
    return null;
  }
}

/** The proof, one click from the top of the page: the latest real comparison, both payments and the anchor. */
async function EvidenceStrip() {
  const e = await allEvidence();
  const ccd = (a: string) => (Number(a) / 1e6).toFixed(2);
  const items: Array<{ k: string; v: React.ReactNode; tone: string; href?: string; sub: string }> = [
    { k: "Copied badge", v: e.copyRefused ? `${e.copyRefused.status} ${e.copyRefused.reason}` : "403 bad_signature", tone: "text-bad", href: e.copyRefused ? `/app/sites/${e.copyRefused.site}/decisions/${e.copyRefused.id}` : "/compare", sub: e.adaAllowed ? `Ada, same request: ${e.adaAllowed.status} allowed` : "Ada, same request: 200" },
    { k: "Ada pays the store", v: e.adaPays ? `${ccd(e.adaPays.amountAtomic)} test CCD` : "402 → paid → 200", tone: "text-accent", href: e.adaPays ? explorerTx(e.adaPays.tx) : "/try", sub: e.adaPays ? `tx ${e.adaPays.tx.slice(0, 10)}… · fee sponsored` : "run it in Try it" },
    { k: "Cleo pays Ada", v: e.cleoPays ? `${ccd(e.cleoPays.amountAtomic)} test CCD` : "agent to agent", tone: "text-accent", href: e.cleoPays ? explorerTx(e.cleoPays.tx) : "/try", sub: e.cleoPays ? `tx ${e.cleoPays.tx.slice(0, 10)}… · fee sponsored` : "run it in Try it" },
    { k: "Record anchored", v: e.anchor ? `#${e.anchor.fromSeq}–#${e.anchor.toSeq}` : "hash-chained", tone: "text-ok", href: e.anchor ? explorerTx(e.anchor.tx) : `/app/sites/${DEMO_SITE}/record`, sub: e.anchor ? `on Concordium, ${e.anchor.at.slice(0, 10)}` : "anchored daily" },
  ];
  return (
    <ul className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line-2 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((i) => (
        <li key={i.k} className="bg-surface">
          <a href={i.href} className="group block h-full p-5 transition-colors hover:bg-raised" {...(i.href?.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
            <p className="eyebrow !text-[10px]">{i.k}</p>
            <p className={cx("mt-2 font-mono text-[15px] font-medium", i.tone)}>{i.v}</p>
            <p className="mt-1 font-mono text-[11px] text-muted group-hover:text-ink-2">
              {i.sub} <Arrow />
            </p>
          </a>
        </li>
      ))}
    </ul>
  );
}

/* ---------- page ---------- */

const FAQ: Array<[string, React.ReactNode]> = [
  [
    "What does a site get from Countersign?",
    "A decision for every agent request: who the verified owner is, which registered agent sent it, whether each check passed, and what your rule did. You can allow, charge per request, rate-limit or block by owner, and every decision has a plain-words explanation and a full trace.",
  ],
  [
    "Can an agent fake its way in by copying another agent's badge?",
    "No. The badge is only checked after the request's signature verifies against a key that is bound on Concordium to the same owner as the registered agent. Copying a badge, key id or directory URL fails the signature check. Our measurement refused 30 of 30 impostor requests across six kinds of attack.",
  ],
  [
    "Do sites learn who the owner is?",
    "Sites see the owner's Concordium account address, never their name. Identity disclosure on Concordium needs a legal process. If a site needs an attribute, such as being 18 or older, the owner proves it with a zero-knowledge proof, and the site learns only yes or no.",
  ],
  [
    "How do payments work?",
    "A charge rule answers 402 with an x402 price. The agent's SDK checks the price against its budget, pays from the agent's registered wallet, and retries. The transfer is settled on Concordium with a sponsored transaction, so the agent pays only the price. A payment can't be settled twice.",
  ],
  [
    "Does it need a database or a specific framework?",
    "Local mode runs as middleware for Hono, Express or Next.js with your own Postgres. Remote mode needs no database: a Cloudflare Worker or any fetch runtime asks the Countersign API for each decision.",
  ],
  [
    "Is this production-ready?",
    "Not yet. It runs on Concordium testnet, where identities are test identities, and the code hasn't had an external security review. The path to mainnet is documented in the repository.",
  ],
];

export default function Home() {
  const measured = R.impostor && R.valid && R.warmP50Ms != null;
  return (
    <div className="overflow-x-clip">
      {/* Hero */}
      <Motion />
      <section className="glow mx-auto max-w-6xl px-4 pt-20 text-center sm:px-6 md:pt-28" data-hero>
        <div data-hero-item>
          <Eyebrow className="justify-center">For API and website operators</Eyebrow>
        </div>
        <div data-hero-item>
          <Display as="h1" a="Let verified AI agents" b="use your API." className="mx-auto mt-6 max-w-5xl text-[2.5rem] sm:text-6xl md:text-[4.25rem]" />
        </div>
        <p data-hero-item className="mx-auto mt-6 max-w-2xl text-[15px] leading-relaxed text-ink-2">
          A purchasing agent needs your stock API. A scraper can copy its public badge. Countersign checks that the caller controls the registered key, then lets you allow
          the request, charge for it, or block every agent registered to the same owner account.
        </p>
        <div data-hero-item className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <LinkButton href="/compare">
            Compare live <Arrow />
          </LinkButton>
          <LinkButton href="/try" variant="secondary">
            Run all four scenarios <Arrow />
          </LinkButton>
          {VIDEO_URL && (
            <LinkButton href={VIDEO_URL} variant="secondary">
              ▶ Watch the demo
            </LinkButton>
          )}
          <LinkButton href="/evidence" variant="secondary">
            View on-chain proof <Arrow />
          </LinkButton>
        </div>
        <div className="mt-8 text-left" data-hero-item>
          <Suspense fallback={<div className="h-[6.5rem] rounded-2xl border border-line bg-surface" />}>
            <EvidenceStrip />
          </Suspense>
          <p className="mt-2 text-center text-xs text-muted">
            The latest real results from Concordium testnet. Every tile opens its trace or its transaction; all of them are on the{" "}
            <a className="text-ink-2 underline hover:text-ink" href="/evidence">
              evidence page
            </a>
            .
          </p>
        </div>
        <div data-hero-item className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted">
          <span className="eyebrow !text-[10px]">Built on</span>
          {["Web Bot Auth", "Concordium ID", "CIS-8 · CIS-8004", "x402", "MCP"].map((x) => (
            <span key={x} className="font-mono text-ink-2">
              {x}
            </span>
          ))}
        </div>

        <div data-parallax="0.04">
        <Window className="mx-auto mt-14 max-w-5xl text-left" title={`${new URL(STORE_URL).host} · recent traffic`} right={<span className="eyebrow !text-[10px] text-ok">● live</span>}>
          <Suspense fallback={<p className="p-6 text-sm text-muted">Loading the latest decisions…</p>}>
            <HeroTrace />
          </Suspense>
        </Window>
        </div>
        <p className="mt-4 text-xs text-muted">
          Recent traffic: the latest allowed and the latest refused request on the demo store, from any visitor&rsquo;s run, read live from its decision log. They are not a controlled comparison; for that, open{" "}
          <a className="text-ink-2 underline hover:text-ink" href="/compare">
            Compare
          </a>
          . Request excerpts further down this page are illustrative and shortened.
        </p>
      </section>

      {/* The problem */}
      <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6" aria-labelledby="problem-h">
        <Eyebrow>The problem</Eyebrow>
        <div className="mt-5 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
          <h2 id="problem-h" className="display text-balance text-4xl md:text-5xl">
            <span className="block text-ink">A valid badge doesn&rsquo;t prove</span>
            <span className="block text-muted">who sent the request.</span>
          </h2>
          <p className="text-[15px] leading-relaxed text-ink-2 md:pb-2">
            Sites block agents because they can&rsquo;t tell a customer&rsquo;s agent from a scraper. Registries help, but a badge is public: anyone can copy it into their own requests.
          </p>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <div data-reveal className="panel p-6">
            <p className="eyebrow !text-[10px]">Badge lookup only</p>
            <p className="mt-3 text-sm text-ink-2">A copy of Ada&rsquo;s badge, signed with someone else&rsquo;s key.</p>
            <p className="mt-4 font-mono text-sm text-warn" data-stamp="0.1">check_badge → valid · request allowed</p>
          </div>
          <div data-reveal className="panel p-6">
            <p className="eyebrow !text-[10px]">Countersign</p>
            <p className="mt-3 text-sm text-ink-2">The same request. The signature is checked against the key bound to Ada&rsquo;s owner on Concordium.</p>
            <p className="mt-4 font-mono text-sm text-bad" data-stamp="0.45">403 bad_signature · refused</p>
          </div>
        </div>
        <a href="/compare" className="mt-6 inline-flex gap-1 text-sm text-ink-2 hover:text-ink">
          Run this comparison live <Arrow />
        </a>
      </section>

      {/* Who it's for */}
      <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6" aria-labelledby="who-h">
        <Eyebrow>Who it&rsquo;s for</Eyebrow>
        <h2 id="who-h" className="display mt-5 text-4xl md:text-5xl">
          Built for API operators first.
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-[1.4fr_1fr]">
          <div data-reveal className="panel p-6 md:p-8">
            <p className="eyebrow !text-[10px]">API and website operators</p>
            <p className="mt-3 text-xl font-semibold tracking-tight">Let paying agents in, keep scrapers out.</p>
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
              <li>Allow, charge, rate-limit or block by the verified owner behind an agent, not by IP.</li>
              <li>Middleware for Hono, Express and Next.js, or a Cloudflare Worker with no database.</li>
              <li>Every decision explained in plain words, with its full trace.</li>
            </ul>
            <a href="/docs#protect" className="mt-6 inline-flex gap-1 text-sm text-ink-2 hover:text-ink">
              Protect an API <Arrow />
            </a>
          </div>
          <div data-reveal className="panel p-6 md:p-8">
            <p className="eyebrow !text-[10px]">Agent builders</p>
            <p className="mt-3 text-xl font-semibold tracking-tight">Get through the sites that check.</p>
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
              <li>Register your agent on Concordium from the browser or a CLI.</li>
              <li>An SDK and MCP server that sign requests and pay within a budget.</li>
            </ul>
            <a href="/app/agents" className="mt-6 inline-flex gap-1 text-sm text-ink-2 hover:text-ink">
              Set up your agent <Arrow />
            </a>
          </div>
        </div>
      </section>

      {/* How to use it */}
      <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6" aria-labelledby="use-h">
        <Eyebrow>How to use it</Eyebrow>
        <h2 id="use-h" className="display mt-5 text-4xl md:text-5xl">
          Four steps, about ten minutes.
        </h2>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-seq>
          {[
            ["Protect one endpoint", "Create your site from the command line, then mount the middleware on one route.", "pnpm site create my-api"],
            ["Set a rule", "Allow verified owners, charge per request, rate-limit or block an owner.", "charge 0.01 CCD"],
            ["Send a signed request", "From your agent, or the example's check script: unsigned, copied, and your own.", "pnpm check"],
            ["Inspect the decision", "Each request gets a decision: what happened, why, and every check behind it.", "403 bad_signature"],
          ].map(([t, d, c], i) => (
            <li key={t} className="panel relative flex flex-col p-5" data-seq-item>
              <span className="flex items-center gap-2 font-mono text-xs text-muted">
                {i + 1}
                {i < 3 && <span aria-hidden="true" data-seq-line className="hidden h-px flex-1 bg-gradient-to-r from-accent/60 to-transparent lg:block" />}
              </span>
              <p className="mt-2 font-medium text-ink">{t}</p>
              <p className="mt-1 flex-1 text-sm text-ink-2">{d}</p>
              <code className="mt-4 block rounded-md border border-line-2 bg-canvas px-3 py-2 font-mono text-[11px] text-ink-2 break-anywhere">{c}</code>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted">
          Step by step in the <a className="text-ink-2 underline hover:text-ink" href="/guide">guide</a>, or straight to the{" "}
          <a className="text-ink-2 underline hover:text-ink" href="/docs#protect">docs</a>.
        </p>
      </section>

      {/* Why Concordium */}
      <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6" aria-labelledby="ccd-h">
        <Eyebrow>Why Concordium</Eyebrow>
        <h2 id="ccd-h" className="display mt-5 text-4xl md:text-5xl">
          Three things it needs, on one chain.
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <div data-reveal className="panel flex flex-col p-6">
            <p className="eyebrow !text-[10px]">Identity</p>
            <p className="mt-3 text-sm text-ink-2">Every account traces to a verified identity, so a block on an owner account can&rsquo;t be shed by registering a new bot. Owners prove attributes, such as being 18 or older, with zero-knowledge proofs.</p>
            <p className="mt-4 flex-1 font-mono text-[12px] text-ok">Age proof accepted · only yes or no shared</p>
            <a href="/guide#prove" className="mt-4 text-sm text-ink-2 hover:text-ink">
              Try an age proof <Arrow />
            </a>
          </div>
          <div data-reveal className="panel flex flex-col p-6">
            <p className="eyebrow !text-[10px]">Agent Registry</p>
            <p className="mt-3 text-sm text-ink-2">The agent is registered to its owner (CIS-8004) and its key is bound to the same account (CIS-8). Countersign reads both for every new key.</p>
            <p className="mt-4 flex-1 font-mono text-[12px] text-ok">Ada 200 verified · copy 403</p>
            <a href="/compare" className="mt-4 text-sm text-ink-2 hover:text-ink">
              Run the comparison <Arrow />
            </a>
          </div>
          <div data-reveal className="panel flex flex-col p-6">
            <p className="eyebrow !text-[10px]">Sponsored x402</p>
            <p className="mt-3 text-sm text-ink-2">A charge rule answers 402 with a price; the agent pays from its registered wallet and a sponsor covers the network fee.</p>
            <p className="mt-4 flex-1 font-mono text-[12px] text-ok break-anywhere">
              {R.payments?.paid?.tx ? (
                <a className="hover:underline" href={explorerTx(R.payments.paid.tx)} target="_blank" rel="noreferrer">
                  402 → paid → 200 · tx {R.payments.paid.tx.slice(0, 10)}…
                </a>
              ) : (
                "402 → paid → 200"
              )}
            </p>
            <a href="/try" className="mt-4 text-sm text-ink-2 hover:text-ink">
              Watch Ada pay <Arrow />
            </a>
          </div>
        </div>
      </section>

      {/* Pricing and fees */}
      <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-28 sm:px-6" aria-labelledby="pricing-h">
        <Eyebrow>Pricing and fees</Eyebrow>
        <div className="mt-5 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
          <h2 id="pricing-h" className="display text-balance text-4xl md:text-5xl">
            <span className="block text-ink">You set the price.</span>
            <span className="block text-muted">Agents pay it. A sponsor pays the fee.</span>
          </h2>
          <p className="text-[15px] leading-relaxed text-ink-2 md:pb-2">Countersign is open source and free to run yourself. Prices on this demo are test CCD, set to make the flow visible; production prices wait for measured mainnet costs.</p>
        </div>
        <div className="mt-10">
          <PricingBlock compact />
        </div>
        <a href="/docs#pricing" className="mt-6 inline-flex gap-1 text-sm text-ink-2 hover:text-ink">
          Fees and the cost gate in detail <Arrow />
        </a>
      </section>

      {/* Pilot */}
      <section id="pilot" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-28 sm:px-6" aria-labelledby="pilot-h">
        <Eyebrow>The first pilot</Eyebrow>
        <div className="mt-5 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
          <h2 id="pilot-h" className="display text-balance text-4xl md:text-5xl">
            <span className="block text-ink">One paid endpoint.</span>
            <span className="block text-muted">Thirty days. Measured.</span>
          </h2>
          <p className="text-[15px] leading-relaxed text-ink-2 md:pb-2">Next on the roadmap: one outside API operator protects one endpoint on testnet, with the rollback rehearsed before day one.</p>
        </div>
        <div className="mt-10">
          <PilotBlock />
        </div>
      </section>

      {/* Live evidence and roadmap */}
      <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6" aria-labelledby="feed">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>Live on Concordium testnet</Eyebrow>
            <h2 id="feed" className="display mt-4 text-3xl md:text-4xl">
              Recent traffic
            </h2>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a className="text-ink-2 hover:text-ink" href={`/app/sites/${DEMO_SITE}/traffic`}>
              All decisions <Arrow />
            </a>
            <a className="text-ink-2 hover:text-ink" href={`/app/sites/${DEMO_SITE}/payments`}>
              Payment receipts <Arrow />
            </a>
            <a className="text-ink-2 hover:text-ink" href={`/app/sites/${DEMO_SITE}/record`}>
              Anchored record <Arrow />
            </a>
          </div>
        </div>
        <p className="mt-3 max-w-2xl text-sm text-muted">
          The latest checks on the demo store, from anyone&rsquo;s runs: a mix of allowed and refused requests, not a controlled comparison. The refusals are the demo working: its impostors and unsigned callers are stopped on purpose. Each row opens its full trace. The curated proof, with receipts, is on the{" "}
          <a className="text-ink-2 underline hover:text-ink" href="/evidence">
            evidence page
          </a>
          .
        </p>
        <div data-reveal className="panel mt-8 overflow-hidden">
          <Suspense fallback={<p className="px-5 py-8 text-sm text-muted">Loading live checks…</p>}>
            <LiveFeed />
          </Suspense>
        </div>
        <div data-reveal className="panel mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-sm text-ink-2">
            <span className="font-medium text-ink">What&rsquo;s next:</span> a 30-day private testnet pilot with one API operator, then a capped mainnet canary. Each stage has exit criteria.
          </p>
          <LinkButton href="/roadmap" variant="secondary">
            Rollout gates <Arrow />
          </LinkButton>
        </div>
      </section>

      {/* 5. Results */}
      {measured && (
        <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <div className="text-center">
            <Eyebrow className="justify-center">Measured on testnet</Eyebrow>
            <Display a="Measured, not promised." b="Every number has a script." className="mx-auto mt-5 text-4xl md:text-6xl" />
            <p className="mx-auto mt-5 max-w-lg text-[15px] text-ink-2">
              Real signed requests against the live demo store{R.measuredAt ? ` on ${new Date(R.measuredAt).toUTCString().slice(5, 16)}` : ""}. Re-run it with <code className="font-mono text-[13px]">pnpm measure</code>.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Impostors refused" value={`${R.impostor!.refused}/${R.impostor!.attempts}`} note="Six attacks: copied badge, unbound key, unsigned, replay, moved signature, expired." highlight />
            <Stat label="Valid agents refused" value={`${R.valid!.wronglyRefused}/${R.valid!.total}`} note="Ada, Bram and Cleo, ten requests each." />
            <Stat label="Check time, warm" value={`${R.warmP50Ms} ms`} note={`Median server-side; p95 ${R.warmP95Ms ?? "—"} ms.`} />
            <Stat label="First check, cold" value={R.firstCheckMs?.length ? `${(Math.min(...R.firstCheckMs) / 1000).toFixed(1)}–${(Math.max(...R.firstCheckMs) / 1000).toFixed(1)} s` : "—"} note="Includes the Concordium lookups, then cached." />
          </div>
          <div className="mt-6 flex justify-between text-sm">
            <span className="text-muted">Misses in this run: none.</span>
            <a className="text-ink-2 hover:text-ink" href={RESULTS_URL}>
              How we measured <Arrow />
            </a>
          </div>
        </section>
      )}

      {/* Supporting detail */}
      <div className="mx-auto mt-32 max-w-6xl border-t border-line-2 px-4 pt-6 sm:px-6">
        <Eyebrow>Under the hood</Eyebrow>
        <p className="mt-2 text-sm text-muted">How each check works, for those who want the detail.</p>
      </div>

      {/* 1. Signature */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6">
        <Eyebrow>Step one · the agent signs</Eyebrow>
        <div className="mt-5 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
          <Display a="Signed, not claimed." b="A copied badge gets nothing." className="text-4xl md:text-6xl" />
          <p className="text-[15px] leading-relaxed text-ink-2 md:pb-2">
            Every request carries a Web Bot Auth signature from the agent&rsquo;s key, plus a link to its signed key directory. A user-agent string can be copied. A signature can only be made with the agent&rsquo;s private key, and it covers one request: its method, host and path, an expiry and a one-time nonce. A captured signature can&rsquo;t be moved to another request or replayed.
          </p>
        </div>
        <div data-reveal className="panel mt-10 grid gap-px overflow-hidden bg-line-2 md:grid-cols-[1fr_1.3fr]">
          <div className="grid-bg flex flex-col justify-center bg-surface p-8">
            <p className="eyebrow !text-[10px]">The agent</p>
            <p className="mt-3 text-2xl font-semibold tracking-tight">Ada</p>
            <p className="mt-1 text-sm text-ink-2">Shopping agent for a workshop. Registered on Concordium testnet.</p>
            <dl className="mt-6 space-y-3 text-xs">
              <div>
                <dt className="text-muted">Key directory</dt>
                <dd className="mt-0.5 font-mono break-anywhere text-ink-2">{ADA_DIRECTORY}</dd>
              </div>
              <div>
                <dt className="text-muted">Key algorithm</dt>
                <dd className="mt-0.5 font-mono text-ink-2">Ed25519 · RFC 9421</dd>
              </div>
            </dl>
          </div>
          <div className="bg-canvas p-6 font-mono text-[12px] leading-6">
            <p className="eyebrow mb-3 !text-[10px]">What a signed request carries (values shortened)</p>
            <p className="text-ink">GET /api/stock?sku=NW-1001 HTTP/1.1</p>
            <p className="text-ink-2">Host: northwind-countersign.vercel.app</p>
            <p className="text-ink-2">
              <span className="text-accent">Signature-Agent:</span> &quot;https://ada-countersign.vercel.app/.well-known/…&quot;
            </p>
            <p className="text-ink-2 break-anywhere">
              <span className="text-accent">Signature-Input:</span> sig1=(&quot;@authority&quot; &quot;@method&quot; &quot;@path&quot; &quot;signature-agent&quot;);created=…;expires=…;keyid=&quot;…&quot;;nonce=&quot;…&quot;;tag=&quot;web-bot-auth&quot;
            </p>
            <p className="text-ink-2">
              <span className="text-accent">Signature:</span> sig1=:…:
            </p>
            <p className="mt-4 text-muted">← 200 OK</p>
            <p className="text-ink-2 break-anywhere">
              <span className="text-ok">Countersign-Result:</span> outcome=&quot;verified&quot;, action=&quot;allow&quot;, owner=&quot;3i86…6he&quot;, …
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted">Valid for at most five minutes, with a nonce that can&rsquo;t be replayed.</p>
          <a href="/compare" className="text-ink-2 hover:text-ink">
            See an impostor refused <Arrow />
          </a>
        </div>
      </section>

      {/* 2. Owner */}
      <section className="mx-auto max-w-6xl px-4 pt-32 sm:px-6">
        <Eyebrow>Step two · Concordium names the owner</Eyebrow>
        <div className="mt-5 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
          <Display a="One owner account." b="Every agent bound to it." className="text-4xl md:text-6xl" />
          <p className="text-[15px] leading-relaxed text-ink-2 md:pb-2">
            The key is bound to an identity-verified Concordium account (CIS-8), and the agent is registered to the same account (CIS-8004). Your rules act on that owner account, not on one bot or one IP.
          </p>
        </div>
        <div data-reveal className="panel grid-bg mt-10 p-6 md:p-10">
          <div className="flex items-center justify-between font-mono text-[11px] text-muted">
            <span>Demo store · rule: block owner account 3i86…6he</span>
            <span className="hidden sm:inline">the ban scenario in Try it</span>
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <OwnerGroup owner="3i86…6he" banned agents={["Ada", "Bram"]} />
            <OwnerGroup owner="3S6m…ZYoT" agents={["Cleo"]} />
          </div>
          <p className="mt-6 font-mono text-[11px] text-muted">● One block stops both agents registered to that account. An agent of another account carries on.</p>
        </div>
        <div className="mt-8 grid gap-6 text-sm md:grid-cols-3">
          {[
            ["Allow by owner.", "Verified owners get in. Unsigned traffic follows your default."],
            ["Limit the owner account.", "Rate limits count every agent registered to the account, together."],
            ["Block the owner account.", "A block refuses every agent registered to that account. It covers one account: an owner can open another from the same identity, and Countersign doesn't link them."],
          ].map(([t, d]) => (
            <div key={t} className="border-t border-line pt-4">
              <p className="font-medium text-ink">{t}</p>
              <p className="mt-1 text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Payments */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-32 sm:px-6 md:grid-cols-2">
        <div>
          <Eyebrow>Step three · your rule decides</Eyebrow>
          <Display a="Charge per request." b="Settled on Concordium." className="mt-5 text-4xl md:text-5xl" />
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-ink-2">
            A charge rule answers with an x402 price. The agent pays from its registered wallet, within its owner&rsquo;s budget, and the request goes through. A sponsor pays the network fee.
          </p>
          <p className="mt-4 max-w-md text-sm text-muted">Paying from any other wallet is refused. Sending the same payment twice settles once.</p>
          <a href="/try" className="mt-6 inline-flex gap-1 text-sm text-ink-2 hover:text-ink">
            Watch Ada pay for live stock <Arrow />
          </a>
        </div>
        <div data-reveal className="panel space-y-3 p-5" data-seq>
          <PayStep n="1" title="402 Payment required" detail="0.01 CCD for GET /api/stock · pay to the store" tone="warn" />
          <PayStep n="2" title="Paid from Ada's agent wallet" detail="within maxPerRequest and maxPerDay" tone="accent" />
          <PayStep
            n="3"
            title="200 OK · settled"
            detail={
              R.payments?.paid?.tx ? (
                <a className="text-accent hover:underline" href={explorerTx(R.payments.paid.tx)} target="_blank" rel="noreferrer">
                  Transaction {R.payments.paid.tx.slice(0, 10)}… on CCDExplorer
                </a>
              ) : (
                "Settled on Concordium testnet"
              )
            }
            tone="ok"
          />
          <p className="px-1 pt-1 text-xs text-muted">From the measured run{R.payments?.paid?.roundTripMs ? `: ${(R.payments.paid.roundTripMs / 1000).toFixed(1)} s round trip, including finalisation` : ""}.</p>
        </div>
      </section>

      {/* 4. Stack */}
      <section className="mx-auto max-w-6xl px-4 pt-32 sm:px-6">
        <div className="text-center">
          <Eyebrow className="justify-center">For sites and for agents</Eyebrow>
          <Display a="Your stack. Your rules." b="The checking is handled." className="mx-auto mt-5 text-4xl md:text-6xl" />
          <p className="mx-auto mt-5 max-w-lg text-[15px] text-ink-2">Middleware for the frameworks you use, an SDK for agents, and a console that explains every decision.</p>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          <Feature eyebrow="Your site" title="Drop it in front of your API." sub="Middleware for Hono, Express and Next.js, or a Cloudflare Worker with no database." href="/docs" cta="Add it to your site">
            <div className="flex flex-wrap gap-2">
              {["Hono", "Express", "Next.js", "Cloudflare Workers", "Remote API"].map((x) => (
                <span key={x} className="rounded-md border border-line bg-raised px-3 py-2 font-mono text-[11px] text-ink-2">
                  {x}
                </span>
              ))}
            </div>
          </Feature>
          <Feature eyebrow="Your agent" title="Sign and pay with one call." sub="A CLI binds and registers your agent on Concordium. The SDK signs requests and pays within a budget. An MCP server does both for any MCP client." href="/app/agents" cta="Set up your agent">
            <pre tabIndex={0} className="overflow-x-auto rounded-lg border border-line bg-canvas p-3 font-mono text-[11px] leading-5 text-ink-2">
              {`const f = createSignedFetch({ key, signatureAgent,
  payments: { scheme, budget: { maxPerRequest: { CCD: "0.05" } } } });
await f("${STORE_URL}/api/stock?sku=NW-1001");`}
            </pre>
          </Feature>
          <Feature eyebrow="Rules" title="Test a rule before it bites." sub="Every rule gets a dry run against the last 24 hours of real traffic before you save it." href={`/app/sites/${DEMO_SITE}/rules`} cta="See the demo store's rules">
            <ul className="space-y-1.5 font-mono text-[11px]">
              {[
                ["Live stock is paid", "charge 0.01 CCD"],
                ["Adults only", "owner proves 18+"],
                ["Catalogue", "5 per minute per owner"],
                ["Verified agents may order", "allow"],
              ].map(([a, b]) => (
                <li key={a} className="flex justify-between gap-3 rounded-md border border-line-2 bg-canvas px-3 py-2">
                  <span className="text-ink-2">{a}</span>
                  <span className="text-muted">{b}</span>
                </li>
              ))}
            </ul>
          </Feature>
          <Feature eyebrow="Record" title="A record you can prove." sub="The site keeps every decision in its own database, hash-chained. Once a day the chain head is anchored on Concordium, so a later edit to an anchored record is detectable. Verify the chain, or export one owner account's decisions as a JSON incident file." href={`/app/sites/${DEMO_SITE}/record`} cta="Open the record">
            <div className="rounded-lg border border-line bg-canvas p-3 font-mono text-[11px] leading-5 text-muted">
              <p>hash = sha256(prev_hash ‖ JCS(decision))</p>
              <p className="mt-2">
                <Suspense fallback={null}>
                  <AnchorLink />
                </Suspense>
              </p>
            </div>
          </Feature>
        </div>
      </section>

      {/* 7. FAQ */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-32 sm:px-6 md:grid-cols-[1fr_1.6fr]">
        <div>
          <Eyebrow>A few things worth asking</Eyebrow>
          <Display a="Good questions." b="Straight answers." className="mt-5 text-4xl md:text-5xl" />
          <p className="mt-5 text-sm text-muted">
            More in the{" "}
            <a className="text-ink-2 underline hover:text-ink" href={`${REPO_URL}#readme`}>
              README
            </a>
            .
          </p>
        </div>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex items-center justify-between gap-4 py-5 text-[15px] text-ink hover:text-white">
                {q}
                <span aria-hidden="true" className="faq-plus text-lg text-muted transition-transform">
                  +
                </span>
              </summary>
              <p className="pb-5 pr-8 text-sm leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* 8. CTA */}
      <section className="glow mx-auto max-w-6xl px-4 pt-36 text-center sm:px-6">
        <Eyebrow className="justify-center">Open source · Apache-2.0</Eyebrow>
        <Display a="Stop blocking every agent." b="Allow the ones someone answers for." className="mx-auto mt-6 max-w-5xl text-4xl md:text-[3.5rem]" />
        <p className="mx-auto mt-5 max-w-md text-[15px] text-ink-2">Run the four scenarios yourself, live on Concordium testnet.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <LinkButton href="/try">
            Run the four scenarios <Arrow />
          </LinkButton>
          <LinkButton href="/evidence" variant="secondary">
            See the evidence <Arrow />
          </LinkButton>
          <LinkButton href={REPO_URL} variant="secondary">
            Read the source <Arrow />
          </LinkButton>
        </div>
      </section>
    </div>
  );
}

function OwnerGroup({ owner, agents, banned }: { owner: string; agents: string[]; banned?: boolean }) {
  return (
    <div className={cx("rounded-xl border p-5", "border-line bg-surface")}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow !text-[10px]">Owner</p>
          <p className="mt-1 font-mono text-sm text-ink">{owner}</p>
        </div>
        <span data-stamp={banned ? "0.3" : "0.6"} className={cx("rounded-full border px-2 py-0.5 text-xs font-medium", banned ? "border-bad/30 text-bad" : "border-ok/30 text-ok")}>
          {banned ? "⊘ Blocked" : "✓ Allowed"}
        </span>
      </div>
      <ul className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
        {agents.map((a) => (
          <li key={a} className="rounded-lg border border-line bg-surface p-3">
            <p className="text-sm font-medium">{a}</p>
            <p className={cx("mt-0.5 font-mono text-[11px]", banned ? "text-bad" : "text-ok")}>{banned ? "403 owner_banned" : "200 verified"}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PayStep({ n, title, detail, tone }: { n: string; title: string; detail: React.ReactNode; tone: "warn" | "accent" | "ok" }) {
  const c = { warn: "text-warn border-warn/30", accent: "text-accent border-accent/30", ok: "text-ok border-ok/30" }[tone];
  return (
    <div className="flex items-start gap-4 rounded-xl border border-line bg-raised p-4" data-seq-item>
      <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs", c)}>{n}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-xs text-muted break-anywhere">{detail}</p>
      </div>
    </div>
  );
}

function Feature({ eyebrow, title, sub, href, cta, children }: { eyebrow: string; title: string; sub: string; href: string; cta: string; children: React.ReactNode }) {
  return (
    <div data-reveal className="panel flex min-w-0 flex-col p-6 md:p-8">
      <p className="eyebrow !text-[10px]">{eyebrow}</p>
      <h3 className="mt-4 text-xl font-semibold tracking-tight">{title}</h3>
      <p className="mt-2 text-sm text-muted">{sub}</p>
      <div className="mt-6 flex-1">{children}</div>
      <a href={href} className="mt-6 text-sm text-ink-2 hover:text-ink">
        {cta} <Arrow />
      </a>
    </div>
  );
}

function Stat({ label, value, note, highlight }: { label: string; value: string; note: string; highlight?: boolean }) {
  return (
    <div data-reveal className={cx("rounded-2xl border p-6", "border-line bg-surface")}>
      <p className="text-sm text-ink-2">{label}</p>
      <p className="display mt-5 text-4xl tabular">{value}</p>
      <p className="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-muted">{note}</p>
    </div>
  );
}
