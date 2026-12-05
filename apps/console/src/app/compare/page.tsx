import type { Metadata } from "next";
import { Card, PageTitle } from "@/components/ui";
import { CompareClient } from "./compare-client";

export const metadata: Metadata = {
  title: "Why a badge lookup isn't enough",
  description: "The same agent requests judged by a badge lookup and by Countersign, live on Concordium testnet.",
};

export default function ComparePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Side by side · live on testnet" title="Why a badge lookup isn't enough" sub="Both columns see the same requests. Only one checks that the caller holds the badge." />
      <Card className="mb-6 grid gap-4 p-4 text-sm md:grid-cols-2">
        <div>
          <h2 className="font-semibold">Badge lookup only</h2>
          <p className="mt-1 text-ink-2">
            Reads the <code>X-Agent-Badge</code> header and asks Concordium&rsquo;s <code>check_badge</code> whether that badge is valid. A badge is public, so anyone can name it.
          </p>
        </div>
        <div>
          <h2 className="font-semibold">Countersign</h2>
          <p className="mt-1 text-ink-2">
            Verifies the request&rsquo;s Web Bot Auth signature against the agent&rsquo;s key directory, then checks on Concordium that the key is bound to a verified owner, the
            registered agent references that key, and the badge is valid.
          </p>
        </div>
        <p className="text-ink-2 md:col-span-2">
          <strong className="font-medium text-ink">Two separate questions.</strong> A valid badge says the agent is registered. It doesn&rsquo;t say the caller <em>is</em> that
          agent. Only a signature made with the registered key proves that, and a copied badge can&rsquo;t produce one.
        </p>
      </Card>
      <CompareClient />
    </div>
  );
}
