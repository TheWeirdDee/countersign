"use client";
import { usePathname } from "next/navigation";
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
  return (
    <nav aria-label="Site" className="no-print -mx-1 flex gap-1 overflow-x-auto border-b border-line">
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
  );
}
