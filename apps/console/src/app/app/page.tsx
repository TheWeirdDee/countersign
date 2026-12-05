import type { Metadata } from "next";
import { q } from "@countersign/db";
import { currentUser } from "@/lib/auth";
import { logoutAction } from "@/lib/actions";
import { Button, Card, Chip, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sites" };

export default async function AppHome() {
  const user = await currentUser();
  const sites = await q<{ slug: string; name: string; hostname: string; is_demo: boolean; role: string | null }>(
    `select s.slug, s.name, s.hostname, s.is_demo, m.role from sites s
     left join site_members m on m.site_id = s.id and m.user_id = $1
     where s.is_demo or m.user_id is not null order by s.is_demo desc, s.name`,
    [user?.id ?? null],
  );
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Console" title="Sites" sub={user ? `Signed in as ${user.username}.` : "Public demo sites are open to everyone. Sign in to manage your own."}>
        {user ? (
          <form action={logoutAction}><Button variant="secondary">Sign out</Button></form>
        ) : (
          <a className="text-sm font-medium text-accent hover:underline" href="/login?next=/app">Sign in</a>
        )}
      </PageTitle>
      <ul className="grid gap-4 md:grid-cols-2">
        {sites.map((s) => (
          <li key={s.slug}>
            <Card className="p-4">
              <a href={`/app/sites/${s.slug}/overview`} className="font-semibold text-accent hover:underline">{s.name}</a>
              <p className="text-sm text-muted">{s.hostname}</p>
              <p className="mt-2 flex gap-2">{s.is_demo && <Chip tone="info">Public demo</Chip>}{s.role && <Chip tone="accent">{s.role === "owner" ? "You own this site" : "Viewer"}</Chip>}</p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
