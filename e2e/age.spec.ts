import { expect, test } from "@playwright/test";

/**
 * Try it → Age check. Before Ada's owner account has proved it is 18 or older, Ada is refused with
 * attribute_required and a link for her owner to prove it; after the proof she is allowed. Either is the scenario
 * working. No payment, so it runs on every deploy.
 */
test("age check: Ada is refused with a proof link for her owner, or allowed after the proof", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/try");
  await page.getByRole("button", { name: "Send Ada to the 18+ shelf" }).click();
  await expect(page.getByText(/^Done: 1 decision below/)).toBeVisible({ timeout: 90_000 });
  const proof = page.getByRole("link", { name: "Prove it with the owner account’s Browser Wallet" });
  if (await proof.count()) {
    await expect(page.locator("#stream ~ div")).toContainText("403");
    expect(await proof.getAttribute("href")).toMatch(/\/prove\/northwind\?owner=[1-9A-HJ-NP-Za-km-z]{50}&attribute=ageOver18$/);
  } else {
    await expect(page.locator("#stream ~ div")).toContainText("200");
  }
});
