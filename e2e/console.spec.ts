import { expect, test } from "@playwright/test";

test("landing page shows real recent decisions and links to the live demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.locator('a[href*="ccdexplorer.io/testnet/transaction/"]').first()).toBeAttached();
});

test("compare: Ada is let in, the impostor holding her public badge is refused", async ({ page }) => {
  await page.goto("/compare");
  await page.getByRole("button", { name: "Send Ada's request" }).click();
  const table = page.locator("table").first();
  await expect(table.locator("tbody tr").first()).toContainText(/HTTP\s*200/, { timeout: 45_000 });
  await page.getByRole("button", { name: "Send the impostor's request" }).click();
  await expect(table.locator("tbody tr").first()).toContainText(/HTTP\s*403/, { timeout: 45_000 });
});

test("demo console traffic page lists decisions with traces", async ({ page }) => {
  await page.goto("/app/sites/northwind/traffic");
  await expect(page.locator("table").first()).toBeVisible();
  const first = page.locator('a[href*="/decisions/"]').first();
  await first.click();
  await expect(page.getByText(/signature/i).first()).toBeVisible();
});

test("owner page asks for a wallet sign-in, and the owner API refuses without a session", async ({ page, request }) => {
  await page.goto("/app/owner");
  await expect(page.getByRole("button", { name: /Sign in with Concordium Browser Wallet/ })).toBeVisible();
  const r = await request.post("/api/owner/setup", { data: { step: "status", publicKeyHex: "00".repeat(32) } });
  expect(r.status()).toBe(401);
  const s = await request.post("/api/owner/session", { data: { account: "3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he", signature: {} } });
  expect(s.status()).toBeGreaterThanOrEqual(400);
});

test("docs and age-proof pages render", async ({ page }) => {
  for (const p of ["/docs", "/prove/northwind?owner=3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he", "/app/agents", "/try"]) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBeLessThan(400);
    await expect(page.locator("h1").first(), p).toBeVisible();
  }
});
