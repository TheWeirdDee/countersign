import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Card, Eyebrow, Mono, PageTitle } from "@/components/ui";
import { DEMO_SITE, REPO_URL, STORE_URL } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "Guide",
  description: "How to use Countersign end to end: watch the demo, set up the Concordium wallet on testnet, register an agent, prove your age, and protect your own API.",
};

const WALLET_URL = "https://chromewebstore.google.com/detail/concordium-wallet/mnnkpffndmickbiakofclnpoiajlegmg";

const TOC: Array<[string, string, string]> = [
  ["words", "The idea in 60 seconds", "Everyone"],
  ["demo", "1. Watch it work", "5 minutes, nothing to install"],
  ["wallet", "2. Set up the Concordium wallet", "Agent owners, 15 minutes"],
  ["owner", "3. Sign in and add an agent", "Agent owners"],
  ["prove", "4. Prove your age for a site", "Agent owners"],
  ["protect", "5. Protect your own API", "API operators, about 10 minutes"],
  ["fix", "When something goes wrong", "Everyone"],
];

function A({ href, children }: { href: string; children: ReactNode }) {
  const ext = href.startsWith("http");
  return (
    <a className="text-accent underline" href={href} {...(ext ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-line-2 pt-10">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 id={`${id}-h`} className="display mt-3 text-2xl md:text-3xl">
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-2.5 pl-5 marker:text-muted">{children}</ol>;
}

function Code({ children }: { children: string }) {
  return (
    <pre tabIndex={0} className="overflow-x-auto rounded-md border border-line bg-canvas p-3 font-mono text-xs text-ink-2">
      {children}
    </pre>
  );
}

const FIXES: Array<[string, ReactNode]> = [
  ["“Another prompt is already open”", "The wallet already has a request waiting. Click the Concordium icon in the browser toolbar, approve or reject what’s there, then press the button again. If nothing shows, close the browser fully and reopen it."],
  ["“Site is not whitelisted” or “not connected”", "This site isn’t connected to the wallet, or not to the account you’re using. Press the button again and approve the connection. If the wallet doesn’t offer the account you want: open the wallet, switch to that account, and connect it when the wallet offers; or remove this site from the wallet’s connected sites and connect again, ticking every account you need."],
  ["“The wallet is on another network”", "Open the wallet’s settings and switch the network to Testnet. Countersign never uses mainnet."],
  ["“Not enough test CCD”", "Use the faucet in the wallet (on the account’s page, testnet only). Each transaction costs a fraction of one test CCD."],
  ["A button is greyed out", "The line under the button says why: usually an earlier step isn’t done yet, or a required field (agent name, agent host) is empty."],
  ["Step 6: “card doesn’t match”", "The file at your card URL must be exactly the bytes from step 5. Upload the downloaded agent-card.json unchanged, wait for your host to serve it, then press the button again."],
  ["Age proof: “made with a different account”", "In the wallet’s proof request, pick the same account the page names at the top. A proof is only recorded for the account that made it."],
  ["Compare or Try it shows 503 / “Try again”", "Concordium’s registry didn’t answer in time. Countersign refuses rather than guessing. Run it again a few seconds later."],
];

export default function GuidePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle
        eyebrow="Guide"
        title="How to use Countersign, end to end"
        sub="Pick the part that fits you. Everything runs on Concordium testnet: test identities, test CCD, no real money."
      />
      <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-1">
            {TOC.map(([id, t, who]) => (
              <li key={id}>
                <a href={`#${id}`} className="block rounded-md px-3 py-2 hover:bg-raised">
                  <span className="block text-ink">{t}</span>
                  <span className="block text-xs text-muted">{who}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-12">
          <section id="words" aria-labelledby="words-h" className="scroll-mt-24">
            <h2 id="words-h" className="text-lg font-semibold text-ink">
              The idea in 60 seconds
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                ["Agent", "A program (often AI) that calls websites and APIs on someone’s behalf. It signs each request with its own key."],
                ["Owner", "The person who answers for the agent: a Concordium account with a verified identity. Sites never see the owner’s name, only the account."],
                ["Badge", "The agent’s entry in Concordium’s Agent Registry, pointing at its key. A badge alone can be copied. A valid signature needs the agent’s private key and covers one request, so it can’t be reused."],
                ["Decision", "What Countersign did with one request (allow, charge, block), why, and which check or rule decided. Every decision is recorded and can be opened."],
              ].map(([k, v]) => (
                <Card key={k} className="p-4 text-sm">
                  <p className="font-medium text-ink">{k}</p>
                  <p className="mt-1 text-ink-2">{v}</p>
                </Card>
              ))}
            </div>
            <p className="mt-4 text-[15px] text-ink-2">
              A site that runs Countersign checks each agent request in three parts: is the signature real, which Concordium account owns that key, and what does this site&rsquo;s rule say about that owner (let in, charge, slow down, block, or ask for an age proof).
            </p>
          </section>

          <Section id="demo" eyebrow="Nothing to install" title="1. Watch it work">
            <Steps>
              <li>
                Open <A href="/compare">Compare</A> and press <strong className="text-ink">Run both requests</strong>. The real agent Ada gets <Mono>200</Mono>; a copy that uses Ada&rsquo;s badge but not her key gets <Mono>403</Mono>. That&rsquo;s the core idea.
              </li>
              <li>
                Open <A href="/try">Try it</A> and run the five scenarios: two agents compared, an agent paying for a page (402, then paid, then 200), an owner being blocked across all their agents, Ada planning and buying from a shopping goal you can edit, and an age check her owner passes with a Concordium ID proof.
              </li>
              <li>
                Each result links to its <strong className="text-ink">decision</strong>. Open one: it shows what happened, why, which rule applied, and every check with its source on Concordium.
              </li>
              <li>
                Look around the <A href={`/app/sites/${DEMO_SITE}/traffic`}>demo console</A>: Traffic (every request), Owners, Payments (with testnet transactions), Bans and Record (the hash chain anchored on chain).
              </li>
              <li>
                The <A href={STORE_URL}>demo store</A> is the site being protected. Its pages show prices and stock; agents use its API.
              </li>
            </Steps>
          </Section>

          <Section id="wallet" eyebrow="Agent owners" title="2. Set up the Concordium wallet (testnet)">
            <p>You need this to sign in as an owner, register an agent, or prove your age. It takes about 15 minutes the first time.</p>
            <Steps>
              <li>
                On a computer, install the <A href={WALLET_URL}>Concordium Browser Wallet</A> in Chrome, Brave or Edge, and create a wallet. Write the recovery phrase on paper; never paste it anywhere, including here.
              </li>
              <li>
                In the wallet&rsquo;s settings, switch the network to <strong className="text-ink">Testnet</strong>.
              </li>
              <li>Create an identity. On testnet the wallet offers a test identity provider; it issues a test identity in a few minutes. Then create an account from that identity.</li>
              <li>On the account&rsquo;s page, use the faucet to get test CCD. Registering an agent costs well under one test CCD in fees.</li>
              <li>
                The first time a Countersign page asks, approve the connection and <strong className="text-ink">tick every account you plan to use</strong>. The wallet only lets this site use accounts you connected. To add one later, switch to it in the wallet and connect it when offered.
              </li>
            </Steps>
          </Section>

          <Section id="owner" eyebrow="Agent owners" title="3. Sign in and add an agent">
            <p>
              Open <A href="/app/owner">Your agents</A> and press sign in. The wallet asks you to sign a one-time message (not a transaction). Once signed in you see every agent registered to your account, where sites refused them, and the <strong className="text-ink">Add an agent</strong> steps:
            </p>
            <Steps>
              <li>
                <strong className="text-ink">The agent&rsquo;s key.</strong> Create a new key in the browser (it downloads as a file; keep it, it&rsquo;s your agent&rsquo;s identity) or load one.
              </li>
              <li>
                <strong className="text-ink">Name and home.</strong> Give the agent a name and the https address of a site you control, then press <em>Check what&rsquo;s already on Concordium</em>.
              </li>
              <li>
                <strong className="text-ink">Bind the key</strong> to your account. Your wallet submits one transaction; wait until the step says finalised.
              </li>
              <li>
                <strong className="text-ink">Register the agent.</strong> A second transaction creates its registry entry (its badge).
              </li>
              <li>
                <strong className="text-ink">Publish two files</strong> on your agent&rsquo;s host: the signed key directory (served by your agent&rsquo;s server with <Mono>@countersign/agent</Mono>) and the Agent Card you download here.
              </li>
              <li>
                <strong className="text-ink">Pin the card on-chain</strong> once your host serves it. The wallet records its address and hash.
              </li>
              <li>
                <strong className="text-ink">Payment wallet.</strong> Set to your own account at registration. Nothing to do.
              </li>
              <li>
                <strong className="text-ink">Live check.</strong> All four checks green means sites can verify your agent.
              </li>
            </Steps>
            <p>
              Every step shows what&rsquo;s happening below its button and in a box at the bottom right, and greyed-out buttons say why. Prefer a terminal? <A href="/app/agents">Set up your agent</A> has the CLI path (<Mono>pnpm countersign setup</Mono>).
            </p>
          </Section>

          <Section id="prove" eyebrow="Agent owners" title="4. Prove your age for a site">
            <p>Some sites only let an agent use certain pages after its owner has proved they are 18 or older. Anyone with a testnet identity can try it:</p>
            <Steps>
              <li>
                Open <A href={`/prove/${DEMO_SITE}`}>the proof page for the demo store</A> (or the link on Your agents, which fills in your account).
              </li>
              <li>Press the button. The page uses the account currently selected in your wallet; to use another, switch account in the wallet first.</li>
              <li>In the wallet&rsquo;s proof request, choose that same account at the top and approve. The wallet builds a zero-knowledge proof: the site learns yes or no, never your date of birth.</li>
              <li>Countersign checks the proof on Concordium and records it for that account for 30 days. Every agent that account owns can then use the site&rsquo;s 18+ pages.</li>
            </Steps>
            <p className="text-sm text-muted">
              Why the account matters: a site&rsquo;s age rule is about the person behind the agent, and Countersign knows that person only as the account that owns the agent. A proof from a different account says nothing about that owner, so it&rsquo;s recorded for the account that made it.
            </p>
          </Section>

          <Section id="protect" eyebrow="API operators" title="5. Protect your own API">
            <p>You need Node 22+, pnpm and a Postgres database (Neon&rsquo;s free plan works). From a clone of the repository:</p>
            <Code>{`cp .env.example .env.local        # then set DATABASE_URL in it
pnpm install --frozen-lockfile
pnpm migrate
pnpm site create my-api --name "My API" --host localhost`}</Code>
            <p>
              Then follow <A href={`${REPO_URL}/tree/main/examples/protect-hono`}>examples/protect-hono</A>: one terminal runs a protected endpoint, the other sends an unsigned request (<Mono>403</Mono>), a copied identity (<Mono>403</Mono>) and, with your own agent from step 3, a verified one (<Mono>200</Mono>).
            </p>
            <p>
              To add Countersign to an existing app (Hono, Express, Next.js, or a Cloudflare Worker in front of anything), see <A href="/docs#protect">Docs: protect an API</A>. Rules (charge, rate-limit, block an owner, require an age proof) are in <A href="/docs#rules">Docs: rules</A>.
            </p>
          </Section>

          <Section id="fix" eyebrow="Troubleshooting" title="When something goes wrong">
            <div className="overflow-hidden rounded-xl border border-line">
              <dl>
                {FIXES.map(([k, v]) => (
                  <div key={k} className="grid gap-1 border-b border-line-2 bg-surface p-4 last:border-b-0 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-4">
                    <dt className="text-sm font-medium text-ink">{k}</dt>
                    <dd className="text-sm text-ink-2">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <p>
              Still stuck? Every link in one place: <A href="/docs#resources">Docs: all links</A>. What&rsquo;s next for the project: <A href="/roadmap">Roadmap</A>.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
