import { notFound } from "next/navigation";
import { siteAccess } from "@/lib/auth";
import { Chip } from "@/components/ui";
import { SiteNav } from "./site-nav";

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">
          Site <span className="font-medium text-ink">{a.site.name}</span>
        </p>
        {a.site.is_demo && <Chip tone="info">Public demo site · read-only</Chip>}
      </div>
      <SiteNav slug={a.site.slug} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
