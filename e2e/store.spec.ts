import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { STORE } from "./urls";

test("store: a browser gets the catalogue; unsigned API calls are refused with a reason", async ({ page, request }) => {
  await page.goto(STORE);
  await expect(page.locator("h1")).toBeVisible();
  await page.locator('a[href^="/p/"]').first().click();
  await expect(page.locator("h1")).toBeVisible();
  const r = await request.get(`${STORE}/api/ping`);
  expect(r.status()).toBe(403);
  expect(r.headers()["content-type"]).toContain("json");
});

test("store: Ada's public key with a forged signature is refused as bad_signature", async ({ request }) => {
  const dirUrl = "https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory";
  const { keys } = (await (await request.get(dirUrl)).json()) as { keys: Array<{ x: string }> };
  const jwk = JSON.stringify({ crv: "Ed25519", kty: "OKP", x: keys[0]!.x });
  const keyid = createHash("sha256").update(jwk).digest("base64url");
  const now = Math.floor(Date.now() / 1000);
  const r = await request.get(`${STORE}/api/catalog`, {
    headers: {
      "signature-agent": `sig1="${dirUrl}"`,
      "signature-input": `sig1=("@method" "@authority" "@path" "signature-agent";key="sig1");created=${now};expires=${now + 60};keyid="${keyid}";nonce="${createHash("sha256").update(String(Math.random())).digest("base64url")}";alg="ed25519";tag="web-bot-auth"`,
      signature: `sig1=:${Buffer.alloc(64).toString("base64")}:`,
    },
  });
  expect(r.status()).toBe(403);
  expect((await r.json()).reason).toBe("bad_signature");
});
