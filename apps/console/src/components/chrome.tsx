import { DEMO_SITE, REPO_URL } from "@/lib/site-url";

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="7" fill="#1d5c86" />
      <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SiteHeader() {
  const nav = [
    { href: "/compare", label: "Compare" },
    { href: "/try", label: "Try it" },
    { href: `/app/sites/${DEMO_SITE}/traffic`, label: "Demo site" },
    { href: "/docs", label: "Add to your site" },
  ];
  return (
    <header className="border-b border-line bg-surface no-print">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Logo />
          <span>Countersign</span>
          <span className="hidden text-sm font-normal text-muted md:inline">Agent access control for websites and APIs</span>
        </a>
        <nav aria-label="Main" className="ml-auto flex flex-wrap gap-1 text-sm">
          {nav.map((n) => (
            <a key={n.href} href={n.href} className="rounded px-2 py-2 text-ink-2 hover:bg-canvas hover:text-ink">
              {n.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line bg-surface no-print">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-6 text-sm text-muted">
        <p className="max-w-xl">
          Runs on Concordium testnet. Owners&rsquo; names are never shown to sites; disclosure needs a legal process. Testnet identities are test identities.
        </p>
        <p className="flex gap-4">
          <a className="hover:text-ink" href={REPO_URL}>
            Source (Apache-2.0)
          </a>
          <a className="hover:text-ink" href="/app/agents">
            For agent owners
          </a>
        </p>
      </div>
    </footer>
  );
}
