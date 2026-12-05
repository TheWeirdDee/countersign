import type { Metadata } from "next";
import { Card } from "@/components/ui";
import { DEMO_SITE } from "@/lib/site-url";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-sm px-4 py-16 sm:px-6 md:py-24">
      <h1 className="display mb-6 text-3xl">Sign in</h1>
      <Card className="p-5">
        <LoginForm next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/app"} />
      </Card>
      <p className="mt-4 text-sm text-muted">
        No account needed to look around: the <a className="text-accent underline" href={`/app/sites/${DEMO_SITE}/traffic`}>demo site</a> is public and read-only.
      </p>
    </div>
  );
}
