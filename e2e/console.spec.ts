import { expect, test } from "@playwright/test";

test("landing page shows real recent decisions and links to the live demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.locator('a[href*="ccdexplorer.io/testnet/transaction/"]').first()).toBeAttached();
});

test("compare: one click runs both; Ada is let in, the copied badge is refused", async ({ page }) => {
  await page.goto("/compare");
  await page.getByRole("button", { name: "Run both requests" }).click();
  await expect(page.getByText("Ada allowed", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Copied badge refused", { exact: true })).toBeVisible({ timeout: 60_000 });
  const table = page.locator("table").first();
  await expect(table).toContainText(/HTTP\s*200/);
  await expect(table).toContainText(/HTTP\s*403/);
});

test("demo console traffic page lists decisions with traces", async ({ page }) => {
  await page.goto("/app/sites/northwind/traffic");
  await expect(page.locator("table").first()).toBeVisible();
  await page.getByRole("link", { name: /^View decision/ }).first().click();
  await expect(page.getByText("What happened")).toBeVisible();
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
  for (const p of ["/docs", "/guide", "/roadmap", "/prove/northwind", "/prove/northwind?owner=3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he", "/app/agents", "/try"]) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBeLessThan(400);
    await expect(page.locator("h1").first(), p).toBeVisible();
  }
});

test("PRD new-agent entry point reaches the wallet setup flow", async ({ page }) => {
  const response = await page.goto("/app/agents/new");
  expect(response?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(/\/app\/owner$/);
  await expect(page.getByRole("button", { name: /Sign in with Concordium Browser Wallet/ })).toBeVisible();
});

test("record verification states its scope and external evidence", async ({ page }) => {
  await page.goto("/app/sites/northwind/record?verify=1");
  await expect(page.getByRole("status")).toContainText(/Consistent:/);
  await expect(page.getByText(/Matched finalized Concordium anchor|Internal consistency only/)).toBeVisible();
});
