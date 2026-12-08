export const CONSOLE_URL = process.env.CONSOLE_URL ?? "https://countersign-live.vercel.app";
export const STORE_URL = process.env.STORE_URL ?? "https://northwind-countersign.vercel.app";
export const REPO_URL = "https://github.com/TheWeirdDee/countersign";
export const DEMO_SITE = process.env.DEMO_SITE_SLUG ?? "northwind";
/** The Countersign site that protects Ada's own paid quote service (apps/agent-host). */
/** An isolated copy of the store's catalogue rules, used only by the "Block the owner" scenario. */
export const BAN_SITE = process.env.BAN_SITE_SLUG ?? "northwind-ban";
export const ADA_QUOTES_SITE = process.env.ADA_SITE_SLUG ?? "ada-quotes";
