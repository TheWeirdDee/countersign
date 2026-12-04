import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CONSOLE_URL } from "@/lib/site-url";
import { SiteHeader, SiteFooter } from "@/components/chrome";

export const metadata: Metadata = {
  metadataBase: new URL(CONSOLE_URL),
  title: { default: "Countersign · Agent access control for websites and APIs", template: "%s · Countersign" },
  description: "Countersign lets your site allow, charge or block AI agents by the verified person who answers for them. Runs on Concordium testnet.",
  applicationName: "Countersign",
  openGraph: {
    type: "website",
    siteName: "Countersign",
    title: "Countersign · Agent access control for websites and APIs",
    description: "Allow, charge or block AI agents by the verified person who answers for them. Signed requests, Concordium Agent Registry, x402.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Countersign: let the agent in, know who answers for it" }],
  },
  twitter: { card: "summary_large_image", title: "Countersign", description: "Agent access control for websites and APIs, on Concordium testnet.", images: ["/og.png"] },
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "32x32" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#1d5c86", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-surface focus:px-3 focus:py-2 focus:rounded">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
