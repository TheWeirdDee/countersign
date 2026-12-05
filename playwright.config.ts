import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end checks against a running deployment (the live testnet one by default). They are read-only and cost
 * nothing: no payments, no transactions. Override the targets with E2E_CONSOLE_URL and E2E_STORE_URL.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 30_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_CONSOLE_URL ?? "https://countersign-live.vercel.app", trace: "retain-on-failure", launchOptions: process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {} },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /layout\.spec\.ts/ },
  ],
});
