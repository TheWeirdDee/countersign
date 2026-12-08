import { expect, test } from "@playwright/test";

/**
 * Try it → Pay per request, then follow each payment's "Full trace" link. Each trace must open (no 404) under the
 * site that made the decision and show the endpoint that was paid for: the store's stock check for Ada, Ada's quote
 * service for Cleo. Opt in: it spends 0.03 test CCD from the demo wallets (testnet only).
 */
test("both payment rows link to the decision that charged them", async ({ page }) => {
  test.skip(process.env.E2E_TESTNET_PAYMENTS !== "1", "Opt in: spends test CCD from the demo wallets.");
  test.setTimeout(240_000);
  await page.goto("/try");
  await page.getByRole("button", { name: "Pay for a stock check" }).click();
  await expect(page.getByText(/^Done: \d+ decisions? below/)).toBeVisible({ timeout: 200_000 });

  // Decision rows (not the payment steps nested inside them): the ones with a trace link and a payment.
  const rows = page.locator("#stream ~ div ol > li", { hasText: "1 · Asked to pay", has: page.getByRole("link", { name: /^Full trace for decision/ }) });
  await expect(rows).toHaveCount(2);
  const expected = [
    { path: "/api/stock", site: "/app/sites/northwind/decisions/" },
    { path: "/quote", site: "/app/sites/ada-quotes/decisions/" },
  ];
  const hrefs: string[] = [];
  for (let i = 0; i < 2; i++) {
    const href = await rows.nth(i).getByRole("link", { name: /^Full trace for decision/ }).getAttribute("href");
    expect(href).toContain(expected[i]!.site);
    hrefs.push(href!);
  }
  for (const [i, href] of hrefs.entries()) {
    const res = await page.goto(href);
    expect(res?.status(), href).toBe(200);
    await expect(page.locator("main")).toContainText(expected[i]!.path);
  }
});
