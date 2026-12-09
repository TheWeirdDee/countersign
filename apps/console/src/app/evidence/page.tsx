import type { Metadata } from "next";
import { explorerTx } from "@countersign/core/explorer";
import { AnchorCard, DecisionCard, EvidenceCard, PaymentCard, ProofCard } from "@/components/business";
import { PageTitle } from "@/components/ui";
import { Motion } from "@/components/motion";
import { ageLoop, allEvidence, latestDecision } from "@/lib/evidence";
import { OBSERVED_FEE } from "@/lib/business";
import { VIDEO_URL } from "@/lib/links";
import { BAN_SITE, REPO_URL } from "@/lib/site-url";
import results from "@/generated/results.json";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Evidence",
  description: "Every Countersign claim, one click from its proof: live decisions, payment receipts in both directions, the anchored record, the age proof and the measured results, all on Concordium testnet.",
};

const R = results as { measuredAt?: string; impostor?: { refused: number; attempts: number }; valid?: { wronglyRefused: number; total: number }; warmP50Ms?: number; warmP95Ms?: number };
const REPLAY_TX = "c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d";

function Section({ n, id, title, sub, children }: { n: number; id: string; title: string; sub: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-line-2 pt-10" aria-labelledby={`${id}-h`}>
      <div className="grid min-w-0 gap-3 md:grid-cols-[16rem_1fr]">
        <div>
          <p className="font-mono text-xs text-muted">{String(n).padStart(2, "0")}</p>
          <h2 id={`${id}-h`} className="mt-1 text-xl font-semibold tracking-tight">
            {title}
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-ink-2">{sub}</p>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2" data-reveal-group>
        {children}
      </div>
    </section>
  );
}

export default async function EvidencePage() {
  const [e, banned, cleoBan, ageRefused, loop] = await Promise.all([
    allEvidence(),
    latestDecision({ reason: "owner_banned", site: BAN_SITE }).then((d) => d ?? latestDecision({ reason: "owner_banned" })),
    latestDecision({ reason: "ok", agent: "Cleo", site: BAN_SITE }),
    latestDecision({ reason: "attribute_required" }),
    ageLoop(),
  ]);
  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 md:py-16">
      <Motion />
      <PageTitle
        eyebrow="Evidence · Concordium testnet"
        title="Every claim, one click from its proof"
        sub={
          <>
            Each card below is read live from the demo sites&rsquo; decision records, or from Concordium itself. Open any of them: the trace shows every check and its source, and each receipt is a transaction you can inspect on CCDExplorer. Nothing here runs on mainnet.
            {commit && (
              <>
                {" "}
                Served by commit{" "}
                <a className="font-mono text-accent hover:underline" href={`${REPO_URL}/commit/${commit}`}>
                  {commit.slice(0, 7)}
                </a>
                .
              </>
            )}
          </>
        }
      />

      <nav aria-label="On this page" className="mb-10 flex flex-wrap gap-2 text-sm">
        {[
          ["Video", "video"],
          ["Copied badge", "compare"],
          ["Payments", "payments"],
          ["Owner block", "block"],
          ["Age proof", "identity"],
          ["Record", "record"],
          ["Measured", "measured"],
          ["Reproduce", "reproduce"],
        ].map(([l, id]) => (
          <a key={id} href={`#${id}`} className="rounded-full border border-line px-3 py-1 text-ink-2 hover:border-ink-2 hover:text-ink">
            {l}
          </a>
        ))}
      </nav>

      <div className="space-y-14">
        <section id="video" className="scroll-mt-20" aria-labelledby="video-h">
          <h2 id="video-h" className="sr-only">
            Demo video
          </h2>
          <div className="panel grid gap-6 p-6 md:grid-cols-[1.4fr_1fr] md:p-8" data-reveal>
            <div>
              <p className="eyebrow !text-[10px]">Start here</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight">{VIDEO_URL ? "The demo in under 3 minutes, then try it yourself" : "Run it yourself in two minutes"}</p>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">
                {VIDEO_URL
                  ? "The video walks through a copied badge being refused, payments in both directions, an owner account being blocked, the age proof and the anchored record. Every screen in it is the live testnet site."
                  : "Compare sends Ada's request and the copied badge side by side. Try it runs the five scenarios: the comparison, payments in both directions, an owner account being blocked, Ada planning and buying, and the age check with Concordium ID. Every run is live on Concordium testnet and lands in the cards below."}
              </p>
            </div>
            <div className="flex flex-col justify-center gap-3">
              {VIDEO_URL ? (
                <a href={VIDEO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-canvas hover:bg-white">
                  ▶ Watch the demo video
                </a>
              ) : null}
              <a href="/compare" className="inline-flex items-center justify-center gap-2 rounded-md border border-line px-4 py-2.5 text-sm text-ink hover:border-ink-2">
                Run the comparison live →
              </a>
              <a href="/try" className="inline-flex items-center justify-center gap-2 rounded-md border border-line px-4 py-2.5 text-sm text-ink hover:border-ink-2">
                Run all five scenarios →
              </a>
            </div>
          </div>
        </section>

        <Section
          n={1}
          id="compare"
          title="A copied badge is refused"
          sub="Ada signs with the key bound to her owner account on Concordium (CIS-8) and registered as her agent (CIS-8004). The impostor copies her badge, key directory and key id but signs with its own key. A badge lookup accepts both; Countersign accepts only Ada."
        >
          <DecisionCard d={e.adaAllowed} eyebrow="Allowed" title="Ada's signed request" tone="ok" fallback="No allowed request from Ada recorded yet." />
          <DecisionCard d={e.copyRefused} eyebrow="Refused" title="The copied badge, signed with another key" tone="bad" fallback="No refused copy recorded yet." />
        </Section>

        <Section
          n={2}
          id="payments"
          title="Payments, both directions"
          sub="A charge rule answers 402 with a price. The agent pays from its registered agent wallet, a sponsor pays the network fee, and the retry gets 200. Ada pays the store; Cleo pays Ada's own Countersign-protected quote service. Each receipt links to the decision it paid for, under the site that charged it."
        >
          <PaymentCard p={e.adaPays} eyebrow="Agent pays a store" title="Ada pays the demo store for live stock" fallback="No settled payment yet." />
          <PaymentCard p={e.cleoPays} eyebrow="Agent pays an agent" title="Cleo pays Ada for a quote" fallback="No settled payment yet." />
          <EvidenceCard
            eyebrow="Single use"
            title="A payment can't pay twice"
            tone="bad"
            className="md:col-span-2"
            links={[
              ["The payment that was replayed", explorerTx(REPLAY_TX)],
              ["The test", `${REPO_URL}/blob/main/e2e/payment.spec.ts`],
            ]}
          >
            On 8 December 2026 a fresh 0.01 test CCD payment got 200 on the live store. Sending the same signed payment again, for the same item and for another one, got <span className="font-mono text-bad">402 payment_invalid</span> both times. Each sponsored
            transfer used {OBSERVED_FEE.energy} energy; the sponsor paid {OBSERVED_FEE.sponsorCcdMin}–{OBSERVED_FEE.sponsorCcdMax} test CCD and the agent paid no fee (read from the chain).
          </EvidenceCard>
        </Section>

        <Section
          n={3}
          id="block"
          title="Block an owner account, stop all its agents"
          sub="Bram and Ada are registered to the same owner account. After that account is blocked, both are refused; Cleo, registered to a different account, carries on. The scenario runs on its own isolated site so it never affects the main store's visitors."
        >
          <DecisionCard d={banned} eyebrow="Refused" title="An agent of the blocked owner account" tone="bad" fallback="Run “Block Bram's owner account” in Try it to record one." />
          <DecisionCard d={cleoBan} eyebrow="Allowed" title="Cleo, a different owner account" tone="ok" fallback="Run “Block Bram's owner account” in Try it to record one." />
        </Section>

        <Section
          n={4}
          id="identity"
          title="Concordium ID: prove 18 or older"
          sub="A rule can require an attribute. The agent gets 403 with a link for its owner; the owner proves the attribute once with a zero-knowledge proof from their Concordium identity, and the site learns only yes or no."
        >
          {loop ? (
            <>
              <DecisionCard d={loop.refused} eyebrow="1 · Refused until proven" title="The agent asks for the adults-only section" tone="warn" fallback="" />
              <ProofCard p={loop.proof} />
              <DecisionCard d={loop.allowed} eyebrow="3 · Same owner account, allowed" title="The same request after the proof" tone="ok" fallback="" />
            </>
          ) : (
            <>
          <DecisionCard d={ageRefused} eyebrow="Refused until proven" title="An agent asks for the adults-only section" tone="warn" fallback="No refusal recorded yet." />
          <ProofCard p={e.proof} />
          <div className="rounded-xl border border-dashed border-line p-5 text-sm text-ink-2 md:col-span-2" data-reveal>
            <p className="font-medium text-ink">Not shown yet</p>
            <p className="mt-1">
              The full loop for one account (refused, then proof, then the same owner&rsquo;s agent allowed) hasn&rsquo;t been recorded yet. The refusal and the proof above are each real, but for
              different accounts. Run it yourself with the{" "}
              <a className="text-accent underline" href="/try">
                age check scenario on Try it
              </a>
              : Ada is refused with a link for her owner account to prove its age; once that account proves it, the same request is allowed and this section shows all three steps.
            </p>
          </div>
            </>
          )}
        </Section>

        <Section
          n={5}
          id="record"
          title="A record you can verify"
          sub="Every decision is appended to a hash chain in the site's own database. Once a day the chain head is anchored on Concordium, so a later edit to an anchored record is detectable. The record page recomputes the whole chain on request and compares it with the latest anchor."
        >
          <AnchorCard a={e.anchor} />
          <EvidenceCard eyebrow="Incident file" title="Export one owner account's decisions" tone="accent" links={[["How it works", `${REPO_URL}/blob/main/docs/architecture.md`]]}>
            A JSON file with each decision, its record hash and the file&rsquo;s own SHA-256, for checking against the chain and its anchors.
          </EvidenceCard>
        </Section>

        <section id="measured" className="scroll-mt-20 border-t border-line-2 pt-10" aria-labelledby="measured-h">
          <div className="grid min-w-0 gap-3 md:grid-cols-[16rem_1fr]">
            <div>
              <p className="font-mono text-xs text-muted">06</p>
              <h2 id="measured-h" className="mt-1 text-xl font-semibold tracking-tight">
                Measured
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-ink-2">
              Real signed requests against the live store{R.measuredAt ? ` on ${R.measuredAt.slice(0, 10)}` : ""}, with a script anyone can re-run (<code className="font-mono">pnpm measure</code>).
            </p>
          </div>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-medium">Claim</th>
                  <th className="py-2 pr-4 font-medium">Result</th>
                  <th className="py-2 pr-4 font-medium">Where</th>
                  <th className="py-2 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="text-ink-2">
                {[
                  ["Impostor requests refused (6 kinds of attack)", R.impostor ? `${R.impostor.refused} of ${R.impostor.attempts}` : "—", "testnet, live store", `${REPO_URL}/blob/main/RESULTS.md`],
                  ["Valid agents wrongly refused", R.valid ? `${R.valid.wronglyRefused} of ${R.valid.total}` : "—", "testnet, live store", `${REPO_URL}/blob/main/RESULTS.md`],
                  ["Check time, warm (median / p95)", R.warmP50Ms != null ? `${R.warmP50Ms} / ${R.warmP95Ms} ms` : "—", "server-side", `${REPO_URL}/blob/main/RESULTS.md`],
                  ["Same payment sent twice", "402 payment_invalid", "testnet, 8 Dec 2026", `${REPO_URL}/blob/main/RESULTS.md#payments-x402-on-concordium-testnet`],
                  ["Quickstart on plain PostgreSQL 16", "403 · 403 · 200", "CI, every push", `${REPO_URL}/blob/main/.github/workflows/ci.yml`],
                  ["Quickstart run outside the project (by an AI assistant, following the guide)", "403 · 403, step 3 skipped", "macOS, Docker postgres:16, 8 Dec 2026", `${REPO_URL}/blob/main/RESULTS.md#outside-quickstart-trial-8-december-2026`],
                  ["Parallel settlements vs sponsor caps", "never over the cap", "CI, PostgreSQL 16", `${REPO_URL}/blob/main/apps/facilitator/test/reserve.test.ts`],
                ].map(([c, r, w, s]) => (
                  <tr key={c} className="border-b border-line-2">
                    <td className="py-2.5 pr-4">{c}</td>
                    <td className="py-2.5 pr-4 font-mono text-[12px] text-ink">{r}</td>
                    <td className="py-2.5 pr-4 text-muted">{w}</td>
                    <td className="py-2.5">
                      <a className="text-accent hover:underline" href={s}>
                        source
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="reproduce" className="scroll-mt-20 border-t border-line-2 pt-10" aria-labelledby="reproduce-h">
          <div className="grid min-w-0 gap-3 md:grid-cols-[16rem_1fr]">
            <div>
              <p className="font-mono text-xs text-muted">07</p>
              <h2 id="reproduce-h" className="mt-1 text-xl font-semibold tracking-tight">
                Reproduce it
              </h2>
            </div>
            <div className="min-w-0 text-sm leading-relaxed text-ink-2">
              <p>
                In the browser: <a className="text-accent underline" href="/compare">Compare</a>, then <a className="text-accent underline" href="/try">Try it</a>. On your machine, with any PostgreSQL 14+ (UTF8):
              </p>
              <pre tabIndex={0} className="mt-3 overflow-x-auto rounded-lg border border-line bg-canvas p-4 font-mono text-[12px] leading-6 text-ink-2">
                {`git clone ${REPO_URL} && cd countersign
cp .env.example .env.local      # set DATABASE_URL
pnpm install --frozen-lockfile && pnpm migrate
pnpm site create my-api --name "My API" --host localhost
cd examples/protect-hono
COUNTERSIGN_SITE=my-api pnpm start   # terminal 1
pnpm check                          # terminal 2: 403, 403, then 200 with your agent`}
              </pre>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
