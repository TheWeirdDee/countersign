import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { STORE } from "./urls";

const PAGES = ["/", "/guide", "/roadmap", "/evidence", "/prove/northwind", "/try", "/compare", "/docs", "/app/agents", "/app/owner", "/prove/northwind?owner=3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he", "/app/sites/northwind/traffic", STORE, `${STORE}/agents`];

for (const p of PAGES) {
  test(`axe: no WCAG 2.2 A/AA violations on ${p}`, async ({ page }) => {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const summary = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.any[0]?.message ?? ""}`);
    expect(summary, summary.join("\n")).toEqual([]);
  });
}
