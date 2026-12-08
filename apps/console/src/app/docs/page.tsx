import type { Metadata } from "next";
import { Card, PageTitle } from "@/components/ui";
import { CONSOLE_URL, REPO_URL } from "@/lib/site-url";
import { LINKS } from "@/lib/links";
import { PilotBlock, PricingBlock } from "@/components/business";

export const metadata: Metadata = { title: "Docs", description: "Protect an API with Countersign, set up an agent, or run the demo locally. Hono, Express, Next.js, Cloudflare Worker and remote mode." };

function Code({ title, children }: { title: string; children: string }) {
  return (
    <figure className="mt-3">
      <figcaption className="text-xs font-medium text-muted">{title}</figcaption>
      <pre tabIndex={0} className="mt-1 overflow-x-auto rounded-md border border-line bg-surface p-3 text-[0.8125rem] leading-relaxed">
        <code>{children.trim()}</code>
      </pre>
    </figure>
  );
}

const TOC = [
  ["protect", "Start: protect an API"],
  ["agent-start", "Start: set up an agent"],
  ["local", "Start: run the demo locally"],
  ["how", "How a check works"],
  ["node", "Node: Hono, Express, Next.js"],
  ["remote", "Remote mode and Cloudflare Workers"],
  ["rules", "Rules"],
  ["agents", "For agent builders"],
  ["responses", "What agents receive"],
  ["pricing", "Pricing and fees"],
  ["pilot", "Pilot"],
  ["resources", "Resources: all links"],
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Docs" title="Get started" sub="Pick where you're starting from. Everything here runs on Concordium testnet, from a clone of the repository: the packages aren't on npm yet." />
      <div className="mb-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["#protect", "Protect an API", "You run an API and want verified agents in, with your rules. About 10 minutes."],
          ["#agent-start", "Set up an agent", "You build an agent and want sites to let it in, and to pay where they charge."],
          ["#local", "Run the demo locally", "You want the whole system on your machine: store, console, agents."],
          ["/guide", "Read the guide", "New here? The whole flow end to end: demo, wallet, agent, age proof, your own API."],
        ].map(([h, t, d]) => (
          <a key={h} href={h} className="panel block p-4 hover:bg-raised">
            <p className="font-semibold text-ink">{t} →</p>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </a>
        ))}
      </div>
      <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="On this page" className="text-sm lg:sticky lg:top-4 lg:self-start">
          <ul className="space-y-1">
            {TOC.map(([id, t]) => (
              <li key={id}>
                <a className="text-accent hover:underline" href={`#${id}`}>
                  {t}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 max-w-3xl space-y-10">
          <section id="protect" aria-labelledby="protect-h" className="scroll-mt-20">
            <h2 id="protect-h" className="text-xl font-semibold">Protect an API</h2>
            <p className="mt-2 text-ink-2">
              <strong className="font-medium text-ink">You need:</strong> Node 22, pnpm 11, and a PostgreSQL 14+ database with UTF8 encoding: a plain local PostgreSQL 16 or Neon&rsquo;s free plan both work (CI runs this guide against <code>postgres:16</code> on every push). With Docker, start Docker Desktop and use the first line below; it listens on port 5433 so a PostgreSQL already on your machine can&rsquo;t answer in its place. For the last step, a registered
              agent of your own (<a className="text-accent underline" href="#agent-start">set one up</a>); the first two checks work without one.
            </p>
            <p className="mt-2 text-ink-2">
              <strong className="font-medium text-ink">How sites are created today:</strong> there is no self-serve sign-up. You run Countersign against your own database and create
              the site and its API keys with <code>pnpm site</code>. The console at this address is a read-only demo of the Northwind store.
            </p>
            <Code title="1. Clone, configure, create your site">{`
docker run -d --name countersign-db -p 5433:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=countersign postgres:16
git clone ${REPO_URL} && cd countersign
cp .env.example .env.local        # set DATABASE_URL=postgres://postgres:postgres@localhost:5433/countersign; leave the rest
pnpm install --frozen-lockfile
pnpm migrate                      # ends with "Done: ..."
pnpm site create my-api --name "My API" --host localhost
`}</Code>
            <Code title="2. Protect one endpoint (examples/protect-hono/server.ts)">{`
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const app = new Hono();
app.use("/api/*", countersign(localCountersign("my-api")));
app.get("/api/hello", (c) => c.json({ owner: c.get("countersign").owner?.account }));
serve({ fetch: app.fetch, port: 8787 });
`}</Code>
            <Code title="3. Terminal 1: start the server (bash or Git Bash)">{`
cd examples/protect-hono
COUNTERSIGN_SITE=my-api pnpm start     # add PORT=8790 here and below if 8787 is taken
`}</Code>
            <Code title="4. Terminal 2: send three requests">{`
cd examples/protect-hono
pnpm check
`}</Code>
            <Code title="Expected output">{`
1. Unsigned request                          → 403  unsigned: Signed request required
2. Copied identity (Ada's key, wrong signer) → 403  bad_signature: Signature doesn't verify
3. Your registered agent: skipped. Set AGENT_JWK_FILE and SIGNATURE_AGENT.
# with AGENT_JWK_FILE and SIGNATURE_AGENT set for your agent:
3. Your registered agent                     → 200  owner 3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he
`}</Code>
            <p className="mt-3 text-ink-2">
              Request 2 names a real agent&rsquo;s public key but signs with another key; its badge is valid, so a badge lookup alone would let it in. Troubleshooting, and what
              each line means:{" "}
              <a className="text-accent underline" href={`${REPO_URL}/tree/main/examples/protect-hono#when-something-fails`}>examples/protect-hono</a>. Next: add{" "}
              <a className="text-accent underline" href="#rules">rules</a>, or use <a className="text-accent underline" href="#remote">remote mode</a> with a key from{" "}
              <code>pnpm site key my-api</code> (revoke with <code>pnpm site revoke &lt;prefix&gt;</code>). When you&rsquo;re done, <code>docker rm -f countersign-db</code> removes the
              database container and its data.
            </p>
          </section>

          <section id="agent-start" aria-labelledby="agent-start-h" className="scroll-mt-20">
            <h2 id="agent-start-h" className="text-xl font-semibold">Set up an agent</h2>
            <p className="mt-2 text-ink-2">
              You need a Concordium testnet account with a verified identity in the{" "}
              <a className="text-accent underline" href="https://docs.concordium.com/en/mainnet/docs/browser-wallet/setup-browser-wallet.html">Browser Wallet</a> (switch it to testnet;
              test CCD comes from the wallet&rsquo;s faucet), and an https host for two small files.
            </p>
            <p className="mt-2 text-ink-2">
              <strong className="font-medium text-ink">Your agent stays where it is.</strong> Only the binding between its signing key and your account (CIS-8) and its registration (CIS-8004)
              go on Concordium; its code, wallet and other keys stay on its own chain. An agent that already holds a Solana (Ed25519) key can bind that same key. An agent with an
              Ethereum key binds a separate Ed25519 signing key, since Web Bot Auth signatures are Ed25519. Registered agents are listed in the{" "}
              <a className="text-accent underline" href="https://agent-registry.concordium.com">Concordium Agent Registry app</a>; for ERC-8004 agents on EVM chains, see{" "}
              <a className="text-accent underline" href="https://8004scan.io">8004scan</a>.
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
              <li>
                <strong className="font-medium text-ink">In the browser:</strong> <a className="text-accent underline" href="/app/owner">Your agents</a> creates the key on your device
                and your wallet submits each step.
              </li>
              <li>
                <strong className="font-medium text-ink">From the command line:</strong> <a className="text-accent underline" href="#agents">the CLI below</a>, or the step-by-step{" "}
                <a className="text-accent underline" href="/app/agents">Set up your agent</a> page.
              </li>
            </ul>
          </section>

          <section id="local" aria-labelledby="local-h" className="scroll-mt-20">
            <h2 id="local-h" className="text-xl font-semibold">Run the demo locally</h2>
            <p className="mt-2 text-ink-2">
              The full system (store, console, agent host, facilitator) needs more than the example above: funded testnet accounts for paying agents and a sponsor, and the demo
              agents&rsquo; keys. The README lists every variable:{" "}
              <a className="text-accent underline" href={`${REPO_URL}#run-the-whole-demo-locally`}>Run it locally</a>. To look around without running anything, use{" "}
              <a className="text-accent underline" href="/compare">Compare</a> and <a className="text-accent underline" href="/try">Try it</a>.
            </p>
          </section>

          <h2 className="border-t border-line pt-8 text-sm font-medium uppercase tracking-wide text-muted">Reference</h2>

          <section id="how" aria-labelledby="how-h">
            <h2 id="how-h" className="text-xl font-semibold">How a check works</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-ink-2">
              <li>The agent signs the request with Web Bot Auth (HTTP Message Signatures, ed25519) and names its key directory in <code>Signature-Agent</code>.</li>
              <li>Countersign fetches the directory, checks the directory&rsquo;s own signature, and verifies the request signature, freshness and nonce.</li>
              <li>On Concordium: the key is bound to an account (CIS-8), the account holds a verified identity, an Agent Registry entry (CIS-8004) references the key, the Agent Card hash matches, and the badge is valid.</li>
              <li>Your rules decide: allow, charge with x402, rate-limit the owner, require an owner proof, or block. Blocking an owner refuses every agent bound to that owner's account.</li>
              <li>The decision is appended to a hash chain whose head is anchored on Concordium.</li>
            </ol>
          </section>

          <section id="node" aria-labelledby="node-h">
            <h2 id="node-h" className="text-xl font-semibold">Node: Hono, Express, Next.js</h2>
            <p className="mt-2 text-ink-2">Local mode runs the whole check in your process and keeps decisions in Postgres. Set <code>DATABASE_URL</code>, run <code>pnpm migrate</code>, and create your site with <code>pnpm site create</code>.</p>
            <Code title="Hono">{`
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const cs = localCountersign("my-site");
app.use("/api/*", countersign(cs));
app.get("/api/data", (c) => c.json({ owner: c.get("countersign").owner?.account }));
`}</Code>
            <Code title="Express">{`
import express from "express";
import { countersignExpress } from "@countersign/verify/express";
import { localCountersign } from "@countersign/verify/local";

const app = express();
app.use(express.raw({ type: "*/*" })); // exact body bytes are bound by Content-Digest
app.use("/api", countersignExpress(localCountersign("my-site")));
// req.countersign is the decision
`}</Code>
            <Code title="Next.js route handler (Node runtime)">{`
import { withCountersign } from "@countersign/verify/next";
import { localCountersign } from "@countersign/verify/local";

export const GET = withCountersign(localCountersign("my-site"), async (req, { countersign }) =>
  Response.json({ agent: countersign.agent?.name }));
`}</Code>
          </section>

          <section id="remote" aria-labelledby="remote-h">
            <h2 id="remote-h" className="text-xl font-semibold">Remote mode and Cloudflare Workers</h2>
            <p className="mt-2 text-ink-2">
              No database on your side: each request&rsquo;s method, URL, headers and body go to <code>{CONSOLE_URL}/api/v1/verify</code> with your site API key, and the answer says
              pass or respond. Requests with a body must forward the exact bytes; they are bound by <code>Content-Digest</code>. Get a key with <code>pnpm site key &lt;slug&gt;</code>.
              If the verify API can&rsquo;t be reached, the request is refused (fail closed).
            </p>
            <Code title="Cloudflare Worker">{`
import { remoteCountersign } from "@countersign/verify/remote";

export default {
  async fetch(request, env) {
    const cs = remoteCountersign({ apiUrl: "${CONSOLE_URL}", apiKey: env.COUNTERSIGN_API_KEY });
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : new Uint8Array(await request.clone().arrayBuffer());
    const r = await cs.enforce(request, body, request.headers.get("cf-connecting-ip") ?? undefined);
    if (r.kind === "respond") return r.response;
    const res = await fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(r.headers)) out.headers.set(k, v);
    return out;
  },
};
`}</Code>
          </section>

          <section id="rules" aria-labelledby="rules-h">
            <h2 id="rules-h" className="text-xl font-semibold">Rules</h2>
            <p className="mt-2 text-ink-2">Rules match on method, path globs (<code>*</code> within a segment, <code>**</code> across), outcome, owner and agent. The first match decides. With no match, verified owners are allowed, unsigned traffic follows the site default, and everything else is blocked.</p>
            <Code title="A charge rule (JSON, as stored)">{`
{ "name": "Live stock is paid",
  "match": { "methods": ["GET"], "paths": ["/api/stock"], "outcomes": ["verified"] },
  "action": { "type": "charge", "amount": "0.01", "asset": "CCD", "requireAgentWallet": true } }
`}</Code>
          </section>

          <section id="agents" aria-labelledby="agents-h">
            <h2 id="agents-h" className="text-xl font-semibold">For agent builders</h2>
            <p className="mt-2 text-ink-2">The CLI creates a key, publishes your key directory, binds the key to your Concordium account, registers the agent and checks the badge. The SDK signs requests and pays x402 prices within a budget.</p>
            <Code title="Set up (testnet, from a clone of this repository)">{`
pnpm countersign init --name my-agent
pnpm countersign setup --name my-agent --owner ./owner.export \\
  --signature-agent https://my-agent.example/.well-known/http-message-signatures-directory \\
  --card-url https://my-agent.example/.well-known/agent-card.json --card-out ./agent-card.ts
# Publish the card bytes written to --card-out at --card-url, then run setup again to finish.
`}</Code>
            <Code title="Signed fetch with a budget">{`
import { createSignedFetch } from "@countersign/agent";
import { concordiumPaymentScheme } from "@countersign/agent/pay";

const f = createSignedFetch({
  key, signatureAgent: "https://my-agent.example/.well-known/http-message-signatures-directory",
  payments: { scheme: concordiumPaymentScheme(wallet), budget: { maxPerRequest: { CCD: "0.05" }, maxPerDay: { CCD: "2" } } },
});
const res = await f("https://shop.example/api/stock?sku=NW-1001");
`}</Code>
            <p className="mt-3 text-sm">
              Step by step: <a className="text-accent underline" href="/app/agents">Set up your agent</a>.
            </p>
          </section>

          <section id="responses" aria-labelledby="responses-h">
            <h2 id="responses-h" className="text-xl font-semibold">What agents receive</h2>
            <p className="mt-2 text-ink-2">
              Refusals are <code>application/problem+json</code> with a stable <code>reason</code> and the decision id. Every response carries <code>Countersign-Result</code>. Unsigned requests get
              <code> Accept-Signature</code> describing what to sign; payment-required responses carry the x402 <code>PAYMENT-REQUIRED</code> header.
            </p>
            <Card className="mt-3 p-3 text-sm">
              Full list of reasons: <a className="text-accent underline" href={`${REPO_URL}/blob/main/docs/reference/reason-codes.md`}>docs/reference/reason-codes.md</a>
            </Card>
          </section>

          <section id="pricing" aria-labelledby="pricing-h" className="scroll-mt-20">
            <h2 id="pricing-h" className="text-xl font-semibold">Pricing and fees</h2>
            <p className="mt-2 text-ink-2">
              A charge rule sets the price; the agent pays it to your account; the facilitator&rsquo;s sponsor pays the network fee within its caps (<code>GET /budget</code> on the facilitator shows the last 24 hours). Interrupted settlements are
              reconciled against the chain by the transaction hash recorded at submission.
            </p>
            <div className="mt-4">
              <PricingBlock />
            </div>
          </section>

          <section id="pilot" aria-labelledby="pilot-h" className="scroll-mt-20">
            <h2 id="pilot-h" className="text-xl font-semibold">Pilot</h2>
            <div className="mt-4">
              <PilotBlock />
            </div>
          </section>

          <section id="resources" aria-labelledby="resources-h" className="scroll-mt-20 border-t border-line pt-8">
            <h2 id="resources-h" className="text-xl font-semibold">Resources: all links</h2>
            <p className="mt-2 text-ink-2">Every live page, API, on-chain receipt and the main code paths. Also in the README under <a className="text-accent underline" href={`${REPO_URL}#all-links`}>All links</a>.</p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              {LINKS.map(([group, items]) => (
                <div key={group}>
                  <h3 className="text-sm font-semibold text-ink">{group}</h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {items.map(([t, u]) => (
                      <li key={u}>
                        <a className="text-accent hover:underline" href={u}>{t}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
