import { expect, test } from "@playwright/test";
import { STORE } from "./urls";

for (const p of ["/", "/compare", "/docs", "/app/owner", STORE]) {
  test(`no horizontal scroll on ${p}`, async ({ page }) => {
    await page.goto(p);
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(w[0], `scrollWidth ${w[0]} > viewport ${w[1]}`).toBeLessThanOrEqual(w[1]!);
  });
}
