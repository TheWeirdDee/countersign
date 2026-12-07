import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { STORE } from "./urls";

for (const width of [320, 375, 430, 768]) {
  test(`public hamburger is compact and usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    const button = page.getByRole("button", { name: /^(Open|Close) main navigation$/ });
    const menu = page.getByRole("navigation", { name: "Main (mobile)", exact: true });
    await expect(button).toBeVisible();
    await expect(menu).toBeHidden();
    const header = await page.locator("header").boundingBox();
    expect(header!.height).toBeLessThanOrEqual(60);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("link", { name: "Demo console", exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Watch a live check", exact: true })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name: "Guide", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await page.mouse.click(2, 730);
    await expect(menu).toBeHidden();
    await button.click();
    await menu.getByRole("link", { name: "Guide", exact: true }).click();
    await expect(page).toHaveURL(/\/guide$/);
    await expect(page.getByRole("navigation", { name: "Main (mobile)", exact: true })).toBeHidden();
  });
}

test("site tabs collapse into a labelled menu with the current page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/app/sites/northwind/traffic");
  const toggle = page.getByRole("button", { name: "Open site navigation", exact: true });
  await expect(toggle).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Site", exact: true })).toBeHidden();
  await toggle.click();
  const menu = page.getByRole("navigation", { name: "Site (mobile)", exact: true });
  await expect(menu.getByRole("link", { name: "Traffic", exact: true })).toHaveAttribute("aria-current", "page");
  await menu.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(menu).toBeHidden();
});

test("desktop navigation returns after resizing without leaving a menu open", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open main navigation", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main (mobile)", exact: true })).toBeHidden();
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(page.getByRole("button", { name: "Open main navigation", exact: true })).toHaveAttribute("aria-expanded", "false");
});

test("the store keeps every navigation destination available on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(STORE);
  const toggle = page.locator("summary[aria-label='Store navigation']");
  const menu = page.getByRole("navigation", { name: "Store (mobile)", exact: true });
  await expect(menu).toBeHidden();
  await toggle.click();
  await expect(menu.getByRole("link", { name: "Solvents and blades (18+)", exact: true })).toBeVisible();
  await menu.getByRole("link", { name: "For AI agents", exact: true }).click();
  await expect(page).toHaveURL(/\/agents$/);
});

for (const width of [320, 375, 430, 768, 1024, 1440]) {
  test(`key pages fit the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/compare", "/try", "/docs", "/app/owner", "/app/sites/northwind/traffic", "/app/sites/northwind/record", STORE]) {
      await page.goto(path);
      const size = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
      expect(size.content, `${path} overflows at ${width}px`).toBeLessThanOrEqual(size.viewport);
    }
  });
}

test("expanded mobile menus meet WCAG A and AA checks", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const [path, name] of [["/", "Open main navigation"], ["/app/sites/northwind/traffic", "Open site navigation"]]) {
    await page.goto(path!);
    await page.getByRole("button", { name: name!, exact: true }).click();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.description}`)).toEqual([]);
  }
});
