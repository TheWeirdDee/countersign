import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { STORE_URL } from "@/lib/site-url";
import { TryClient } from "./try-client";

export const metadata: Metadata = { title: "Try it", description: "Run live Countersign checks against a demo store on Concordium testnet." };

export default function TryPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle
        eyebrow="Live on Concordium testnet"
        title="Try it"
        sub={
          <>
            Each button runs real agents on the server against the demo store at{" "}
            <a className="text-accent underline" href={STORE_URL}>
              {STORE_URL.replace("https://", "")}
            </a>
            . Signatures, registry lookups and payments are live on Concordium testnet.
          </>
        }
      />
      <TryClient />
    </div>
  );
}
