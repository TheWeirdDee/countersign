"use client";
import { usePathname } from "next/navigation";
import { MobileNav } from "@/components/mobile-nav";
import { cx } from "@/components/ui";

const TABS = [
  ["overview", "Overview"],
  ["traffic", "Traffic"],
  ["rules", "Rules"],
  ["owners", "Owners"],
  ["bans", "Blocked owners"],
  ["payments", "Payments"],
  ["record", "Record"],
  ["settings", "Settings"],
] as const;

export function SiteNav({ slug }: { slug: string }) {
  const path = usePathname();
  const links = TABS.map(([key, label]) => {
    const href = `/app/sites/${slug}/${key}`;
    return { href, label, current: path === href || path.startsWith(`${href}/`) || (key === "traffic" && path.includes("/decisions/")) };
  });
  return (
    <>
      <div className="no-print relative flex items-center justify-between gap-3 border-b border-line pb-3 lg:hidden">
        <p className="text-sm font-medium">{links.find((link) => link.current)?.label ?? "Site navigation"}</p>
        <MobileNav label="Site" links={links} />
      </div>
    <nav aria-label="Site" className="no-print -mx-1 hidden gap-1 lg:flex overflow-x-auto border-b border-line">
      {TABS.map(([k, label]) => {
        const href = `/app/sites/${slug}/${k}`;
        const active = path === href || path.startsWith(`${href}/`) || (k === "traffic" && path.includes("/decisions/"));
        return (
          <a key={k} href={href} aria-current={active ? "page" : undefined}
            className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm", active ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink")}>
            {label}
          </a>
        );
      })}
    </nav>
    </>
  );
}
