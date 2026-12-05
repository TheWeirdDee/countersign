import type { Metadata } from "next";
import { Card, PageTitle } from "@/components/ui";
import { CONSOLE_URL, REPO_URL } from "@/lib/site-url";

export const metadata: Metadata = { title: "Add Countersign to your site", description: "Install Countersign in a Hono, Express or Next.js app, a Cloudflare Worker, or call it remotely." };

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
  ["how", "How a check works"],
  ["node", "Node: Hono, Express, Next.js"],
  ["remote", "Remote mode and Cloudflare Workers"],
  ["rules", "Rules"],
  ["agents", "For agent builders"],
  ["responses", "What agents receive"],
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Docs" title="Add Countersign to your site" sub="Countersign runs as middleware in front of the routes you choose. Everything here runs on Concordium testnet." />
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
        <div className="max-w-3xl space-y-10">
          <section id="how" aria-labelledby="how-h">
            <h2 id="how-h" className="text-xl font-semibold">How a check works</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-ink-2">
              <li>The agent signs the request with Web Bot Auth (HTTP Message Signatures, ed25519) and names its key directory in <code>Signature-Agent</code>.</li>
              <li>Countersign fetches the directory, checks the directory&rsquo;s own signature, and verifies the request signature, freshness and nonce.</li>
              <li>On Concordium: the key is bound to an account (CIS-8), the account holds a verified identity, an Agent Registry entry (CIS-8004) references the key, the Agent Card hash matches, and the badge is valid.</li>
              <li>Your rules decide: allow, charge with x402, rate-limit the owner, require an owner proof, or block. Blocking an owner refuses every agent they run.</li>
              <li>The decision is appended to a hash chain whose head is anchored on Concordium.</li>
            </ol>
          </section>

          <section id="node" aria-labelledby="node-h">
            <h2 id="node-h" className="text-xl font-semibold">Node: Hono, Express, Next.js</h2>
            <p className="mt-2 text-ink-2">Local mode runs the whole check in your process and keeps decisions in Postgres. Set <code>DATABASE_URL</code>, apply the migrations, and create your site with the seed script or the API.</p>
            <Code title="Hono">{`
import { countersign } from "@countersign/verify/hono";
import { localCountersign } from "@countersign/verify/local";

const cs = localCountersign("my-site");
app.use("/api/*", countersign(cs));
app.get("/api/data", (c) => c.json({ owner: c.get("countersign").owner?.account }));
`}</Code>
            <Code title="Express">{`
import { countersignExpress } from "@countersign/verify/express";
app.use("/api", countersignExpress(localCountersign("my-site")));
// req.countersign is the decision
`}</Code>
            <Code title="Next.js route handler">{`
import { withCountersign } from "@countersign/verify/next";
export const GET = withCountersign(localCountersign("my-site"), async (req, { countersign }) =>
  Response.json({ agent: countersign.agent?.name }));
`}</Code>
          </section>

          <section id="remote" aria-labelledby="remote-h">
            <h2 id="remote-h" className="text-xl font-semibold">Remote mode and Cloudflare Workers</h2>
            <p className="mt-2 text-ink-2">
              No database on your side: each request&rsquo;s method, URL, headers and body go to <code>{CONSOLE_URL}/api/v1/verify</code> with your site API key, and the answer says
              pass or respond. Requests with a body must forward the exact bytes; they are bound by <code>Content-Digest</code>.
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
        </div>
      </div>
    </div>
  );
}
