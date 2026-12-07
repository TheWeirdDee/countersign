import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {expect,test} from "@playwright/test";
const enabled=process.env.E2E_AUTHENTICATED==="1";

test("owner account signature opens setup, exports a key, and signs out",async({page})=>{
  test.skip(!enabled,"Opt in with local testnet wallet fixtures.");
  test.setTimeout(120000);
  const wallet=JSON.parse(await readFile(".countersign/wallets/owner-a.json","utf8"));
  const sdk=createRequire(resolve("apps/console/package.json"))("@concordium/web-sdk");
  const challenge=await page.request.post("/api/owner/challenge");
  expect(challenge.status()).toBe(200);
  const {message}=await challenge.json();
  const signature=await sdk.signMessage(sdk.AccountAddress.fromBase58(wallet.address),message,sdk.buildBasicAccountSigner(wallet.signKeyHex));
  const session=await page.request.post("/api/owner/session",{data:{account:wallet.address,signature}});
  expect(session.status(),"The real wallet signature must be verified by the node").toBe(200);
  await page.goto("/app/agents/new");
  await expect(page.getByRole("button",{name:"Create a new key",exact:true})).toBeVisible();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Create a new key",exact:true}).click();
  expect((await download).suggestedFilename()).toMatch(/\.jwk$/);
  await expect(page.getByRole("status").getByText("Key created and downloaded. Keep the file safe.")).toBeVisible();
  await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(page.getByRole("button",{name:/Sign in with Concordium Browser Wallet/})).toBeVisible();
});

test("operator signs in, opens their console, and signs out",async({page})=>{
  test.skip(!enabled,"Opt in with local operator fixtures.");
  const seed=await readFile(".countersign/seed.env","utf8");
  const entry=(name:string)=>seed.match(new RegExp(`^${name}=(.*)$`,"m"))?.[1]?.trim().replace(/^["']|["']$/g,"");
  const username=entry("ADMIN_USERNAME")??"admin";
  const generated=JSON.parse(await readFile(".countersign/generated.json","utf8"));
  const password=entry("ADMIN_PASSWORD")??generated.ADMIN_PASSWORD;
  await page.goto("/login");
  await page.getByLabel("Username",{exact:true}).fill(username);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText(`Signed in as ${username}.`,{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/app");
  await expect(page.getByRole("link",{name:"Sign in",exact:true})).toBeVisible();
});
