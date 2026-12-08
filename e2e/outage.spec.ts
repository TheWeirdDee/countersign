import { expect, test, type Route } from "@playwright/test";

/**
 * Registry outages in the demo UI, with the demo API answers replaced in the browser (page.route), so they run
 * against the live site without a real outage. An outage must show as "Registry temporarily unavailable", never as
 * a verdict on the agent, and a run is only "Done" when it showed what the scenario is meant to show.
 */
const step = (o: Record<string, unknown>) => ({ agent: "Ada", label: "Signs with her own registered key", request: "GET /api/catalog", ms: 600, site: "northwind", ...o });
const unavailable = step({ status: 503, reason: "registry_unavailable", outcome: "unverified", retried: true, baseline: { verdict: "allowed", detail: "check_badge(x) → badge_valid: true" } });

test("compare: a sustained outage is shown as an outage, not as Ada refused", async ({ page }) => {
  await page.route("**/api/demo/compare", (r: Route) => r.fulfill({ json: { step: unavailable } }));
  await page.goto("/compare");
  await page.getByRole("button", { name: "Send Ada's request" }).click();
  await expect(page.getByText("Registry temporarily unavailable: Ada's request")).toBeVisible();
  await expect(page.getByText(/after one automatic retry/)).toBeVisible();
  await expect(page.getByText("Ada refused", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Ada allowed", { exact: true })).toHaveCount(0);
});

test("compare: a first 503 resolved by the retry shows the real verdict", async ({ page }) => {
  await page.route("**/api/demo/compare", (r: Route) => r.fulfill({ json: { step: step({ status: 200, reason: "ok", outcome: "verified", retried: true }) } }));
  await page.goto("/compare");
  await page.getByRole("button", { name: "Send Ada's request" }).click();
  await expect(page.getByText("Ada allowed", { exact: true })).toBeVisible();
  await expect(page.getByText("Registry temporarily unavailable", { exact: false })).toHaveCount(0);
});

const ndjson = (lines: unknown[]) => lines.map((l) => JSON.stringify(l)).join("\n") + "\n";

test("try it: a run that met an outage doesn't say Done", async ({ page }) => {
  await page.route("**/api/demo/run", (r: Route) =>
    r.fulfill({
      contentType: "application/x-ndjson",
      body: ndjson([
        { type: "step", step: unavailable },
        { type: "step", step: step({ agent: "Impostor", status: 403, reason: "bad_signature" }) },
        { type: "done", ms: 2100, decisions: 0, outcome: "unavailable", note: "Concordium's registry was temporarily unavailable for 1 of 2 requests, so it was refused (Countersign fails closed). Try again shortly." },
      ]),
    }),
  );
  await page.goto("/try");
  await page.getByRole("button", { name: "Send Ada and the impostor" }).click();
  await expect(page.locator("#run-status")).toContainText("Registry temporarily unavailable");
  await expect(page.getByRole("link", { name: /Registry temporarily unavailable, see below/ })).toBeVisible();
  await expect(page.getByText(/^Done: \d+ decisions? below/)).toHaveCount(0);
});

test("try it: a stream that ends without its final event is reported as cut off", async ({ page }) => {
  await page.route("**/api/demo/run", (r: Route) =>
    r.fulfill({ contentType: "application/x-ndjson", body: ndjson([{ type: "step", step: step({ status: 200, reason: "ok", payment: { transaction: "ab".repeat(32) } }) }]) }),
  );
  await page.goto("/try");
  await page.getByRole("button", { name: "Pay for a stock check" }).click();
  await expect(page.locator("#run-status")).toContainText("This run stopped before the end (the connection closed before the run reported its end)");
  await expect(page.locator("#run-status")).toContainText("1 settled payment");
  await expect(page.getByText(/^Done: \d+ decisions? below/)).toHaveCount(0);
});
