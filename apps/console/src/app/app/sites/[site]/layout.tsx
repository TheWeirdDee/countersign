import { notFound } from "next/navigation";
import { siteAccess } from "@/lib/auth";
import { Chip } from "@/components/ui";
import { SiteNav } from "./site-nav";

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="eyebrow flex items-center gap-2"><span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />Site · <span className="normal-case tracking-normal text-ink">{a.site.name}</span></p>
        {a.site.is_demo && <Chip tone="info">Public demo site · read-only</Chip>}
      </div>
      <SiteNav slug={a.site.slug} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
