import { MobileNav } from "./mobile-nav";
import { DEMO_SITE, REPO_URL, STORE_URL } from "@/lib/site-url";

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#ededea" />
      <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#080a09" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV = [
  { href: "/guide", label: "Guide" },
  { href: "/try", label: "Try it" },
  { href: "/compare", label: "Compare" },
  { href: "/evidence", label: "Evidence" },
  { href: "/docs", label: "Docs" },
  { href: "/app/agents", label: "For agents" },
  { href: "/roadmap", label: "Roadmap" },
];

export function SiteHeader() {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-line-2 bg-canvas/75 backdrop-blur-md supports-[backdrop-filter]:bg-canvas/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <a href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight" aria-label="Countersign home">
          <Logo size={20} />
          <span>Countersign</span>
        </a>
        <nav aria-label="Main" className="mx-auto hidden items-center gap-0.5 text-[13px] lg:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="rounded-md px-3 py-2 text-ink-2 transition-colors hover:text-ink">
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <a href={`/app/sites/${DEMO_SITE}/traffic`} className="hidden rounded-md px-3 py-2 text-[13px] text-ink-2 hover:text-ink xl:inline-flex">
            Demo console
          </a>
          <a href="/try" className="hidden h-11 shrink-0 items-center whitespace-nowrap rounded-md bg-ink px-3.5 text-[13px] font-medium text-canvas transition-colors hover:bg-white sm:inline-flex">
            Watch a live check
          </a>
          <MobileNav label="Main" links={[...NAV, { href: `/app/sites/${DEMO_SITE}/traffic`, label: "Demo console" }]} action={{ href: "/try", label: "Watch a live check" }} />
        </div>
      </div>

    </header>
  );
}

const COLS: Array<[string, Array<[string, string]>]> = [
  ["Product", [["Guide", "/guide"], ["Try it", "/try"], ["Compare", "/compare"], ["Evidence", "/evidence"], ["Demo console", `/app/sites/${DEMO_SITE}/traffic`], ["Demo store", STORE_URL]]],
  ["Build", [["Add to your site", "/docs"], ["Set up your agent", "/app/agents"], ["Your agents (wallet)", "/app/owner"], ["Reason codes", `${REPO_URL}/blob/main/docs/reference/reason-codes.md`], ["Results", `${REPO_URL}/blob/main/RESULTS.md`]]],
  ["Project", [["Roadmap", "/roadmap"], ["Pilot and pricing", "/#pilot"], ["Source (Apache-2.0)", REPO_URL], ["Architecture", `${REPO_URL}/blob/main/docs/architecture.md`], ["Path to mainnet", `${REPO_URL}/blob/main/docs/path-to-mainnet.md`], ["Security", `${REPO_URL}/blob/main/SECURITY.md`]]],
];

export function SiteFooter() {
  return (
    <footer className="no-print mt-24 border-t border-line-2">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <Logo size={22} />
            <span>Countersign</span>
          </a>
          <p className="mt-3 max-w-xs text-sm text-muted">Agent access control for websites and APIs, by the verified person behind each agent.</p>
          <p className="mt-4 text-xs text-muted">Runs on Concordium testnet. Testnet identities are test identities.</p>
        </div>
        {COLS.map(([h, links]) => (
          <div key={h}>
            <p className="text-sm font-medium text-ink">{h}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {links.map(([l, href]) => (
                <li key={l}>
                  <a href={href} className="text-muted transition-colors hover:text-ink">
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line-2">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted sm:px-6">
          <p>Owners&rsquo; names are never shown to sites. Disclosure needs a legal process.</p>
          <p className="eyebrow !text-[10px]">Web Bot Auth · Concordium · x402</p>
        </div>
      </div>
    </footer>
  );
}
