// Captures the real screens for the demo video: full-page 2x screenshots plus the document position
// (CSS px) of each element the camera, cursor and underlines point at. Live pages come from the
// deployed testnet site; running the scenarios sends real signed requests and test-CCD payments.
//
//   node scripts/capture.mjs live            # live site
//   OWNER_COOKIE=cs_owner=... node scripts/capture.mjs local   # signed-in owner page from a local dev server
import { chromium } from "@playwright/test";
import { mkdir, writeFile, readFile } from "node:fs/promises";

const MODE = process.argv[2] ?? "live";
const LIVE = process.env.CAPTURE_URL ?? "https://countersign-live.vercel.app";
const LOCAL = process.env.LOCAL_URL ?? "http://localhost:3911";
const OUT = new URL("../public/shots/", import.meta.url);
await mkdir(OUT, { recursive: true });
const metaFile = new URL("shots.json", OUT);
const meta = JSON.parse(await readFile(metaFile, "utf8").catch(() => "{}"));

const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM });
const W = 1920, H = 1080;

async function ctx(cookie, base) {
  const c = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: "dark", reducedMotion: "reduce" });
  if (cookie) {
    const [name, ...v] = cookie.split("=");
    await c.addCookies([{ name, value: v.join("="), url: base }]);
  }
  return c;
}

/** Document-space rect of the first match, in CSS px. */
async function rect(page, locator) {
  const l = typeof locator === "string" ? page.locator(locator).first() : locator.first();
  await l.waitFor({ state: "attached", timeout: 30000 });
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
  });
}

async function shot(page, name, rects) {
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} *{caret-color:transparent!important}" });
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
  const out = {};
  for (const [k, loc] of Object.entries(rects)) {
    try {
      out[k] = await rect(page, loc);
    } catch {
      console.warn(`  ${name}: no element for "${k}"`);
    }
  }
  // Keep each image only as tall as the camera needs: very tall layers exceed Chrome's GPU texture limit and render tiled.
  const page_h = await page.evaluate(() => document.documentElement.scrollHeight);
  const bottom = Math.max(H, ...Object.values(out).map((r) => r.y + r.h)) + 700;
  const height = Math.min(page_h, bottom);
  await page.screenshot({ path: new URL(`${name}.jpg`, OUT).pathname.replace(/^\/(\w:)/, "$1"), fullPage: true, clip: { x: 0, y: 0, width: W, height }, type: "jpeg", quality: 92 });
  meta[name] = { file: `shots/${name}.jpg`, width: W, height, rects: out, source: MODE === "live" ? "live" : "local", url: page.url(), capturedAt: new Date().toISOString() };
  console.log(`${name}: ${height}px, ${Object.keys(out).length} rects`);
}

if (MODE === "live") {
  const c = await ctx();
  const p = await c.newPage();

  // Landing: hero and the problem section.
  await p.goto(LIVE + "/", { waitUntil: "networkidle" });
  await shot(p, "landing", {
    hero: "h1",
    problemTitle: "#problem-h",
    badgeCard: p.locator(".panel", { hasText: "Badge lookup only" }),
    csCard: p.locator(".panel", { hasText: "403 bad_signature" }),
  });

  // Compare: before and after one click.
  await p.goto(LIVE + "/compare", { waitUntil: "networkidle" });
  await shot(p, "compare-before", { run: p.getByRole("button", { name: "Run both requests" }), table: "table" });
  // A cold registry lookup can time out (Countersign then refuses with 503 rather than guess). Retry until Ada passes.
  for (let attempt = 1; ; attempt++) {
    await p.getByRole("button", { name: "Run both requests" }).click();
    await p.getByText("Copied badge refused", { exact: true }).waitFor({ timeout: 90000 });
    await p.getByRole("button", { name: "Run both requests" }).waitFor({ state: "visible" });
    await p.waitForTimeout(800);
    if (await p.getByText("Ada allowed", { exact: true }).count()) break;
    if (attempt === 3) throw new Error("Ada wasn't allowed after 3 runs");
    console.log(`  compare: Ada not allowed on run ${attempt} (${await p.locator("table tbody tr", { hasText: "Ada" }).first().innerText()}); running again`);
    await p.goto(LIVE + "/compare", { waitUntil: "networkidle" });
  }
  await shot(p, "compare-after", {
    run: p.getByRole("button", { name: "Run both requests" }),
    adaCard: p.locator(".rounded-xl", { has: p.getByText("Ada allowed", { exact: true }) }).last(),
    evilCard: p.locator(".rounded-xl", { has: p.getByText("Copied badge refused", { exact: true }) }).last(),
    table: "table",
    badgeCol: p.getByRole("columnheader", { name: "Badge lookup only" }),
    csCol: p.getByRole("columnheader", { name: "Countersign" }),
    row1: "table tbody tr:nth-child(1)",
    row2: "table tbody tr:nth-child(2)",
    ok200: p.locator("td", { hasText: /HTTP\s*200/ }).last(),
    no403: p.locator("td", { hasText: /HTTP\s*403/ }).last(),
  });

  // The impostor's decision.
  const link = await p.locator("table tbody tr", { hasText: /HTTP\s*200/ }).getByRole("link").first().getAttribute("href");
  await p.goto(new URL(link, LIVE).href, { waitUntil: "networkidle" });
  await shot(p, "decision", {
    title: "h1",
    summary: "dl",
    checks: "#checks",
    who: "section[aria-labelledby=who]",
    checksList: "section[aria-labelledby=checks] ol",
  });
  meta.decision.decisionId = link.split("/").pop();

  // Try it: pay.
  await p.goto(LIVE + "/try", { waitUntil: "networkidle" });
  await shot(p, "try-before", { payBtn: p.getByRole("button", { name: "Pay for a stock check" }), banBtn: p.getByRole("button", { name: "Block Bram's owner account" }) });
  await p.getByRole("button", { name: "Pay for a stock check" }).click();
  await p.getByText(/^Done: \d+ decisions? below/).waitFor({ timeout: 180000 });
  await p.waitForTimeout(800);
  const payRow = p.locator("#stream ~ div ol > li", { hasText: "1 · Asked to pay" }).first();
  const step = (n) => payRow.locator("ol > li").nth(n);
  await shot(p, "try-pay", {
    payBtn: p.getByRole("button", { name: "Pay for a stock check" }),
    stream: "#stream",
    row1: payRow,
    s402: step(0),
    sPaid: step(1),
    s200: step(2),
  });
  const tx = await step(1).getByRole("link", { name: "transaction", exact: true }).getAttribute("href");
  meta["try-pay"].tx = tx;

  // Try it: ban.
  await p.getByRole("button", { name: "Block Bram's owner account" }).click();
  await p.getByText(/^Done: \d+ decisions? below/).waitFor({ timeout: 180000 });
  await p.waitForTimeout(800);
  const row = (t) => p.locator("#stream ~ div ol > li", { hasText: t }).last();
  await shot(p, "try-ban", {
    banBtn: p.getByRole("button", { name: "Block Bram's owner account" }),
    stream: "#stream",
    list: "#stream ~ div ol",
    bramBlocked: row(/is blocked/),
    adaBlocked: row("same blocked owner"),
    cleo: row("Different owner, not blocked"),
  });

  // The payment on CCDExplorer.
  if (tx) {
    try {
      await p.goto(tx, { waitUntil: "networkidle", timeout: 60000 });
      await p.waitForTimeout(3000);
      await shot(p, "explorer", { body: "body" });
      meta.explorer.tx = tx;
    } catch (e) {
      console.warn("explorer:", e.message);
    }
  }

  // Prove, docs, record.
  await p.goto(LIVE + "/prove/northwind", { waitUntil: "networkidle" });
  await shot(p, "prove", { title: "h1", yesno: p.getByText(/never your date of birth/), button: p.getByRole("button", { name: /Prove with/ }) });
  await p.goto(LIVE + "/docs", { waitUntil: "networkidle" });
  await shot(p, "docs", { protect: "#protect", snippet: p.locator("pre", { hasText: "countersign(" }), mount: p.locator("pre", { hasText: "app.use(" }) });
  await p.goto(LIVE + "/app/sites/northwind/record", { waitUntil: "networkidle" });
  await shot(p, "record", { title: "h1", anchored: p.locator("div", { has: p.getByText("Latest anchored on Concordium") }).last() });
  await c.close();
} else if (MODE === "decision") {
  // One decision page by id: node scripts/capture.mjs decision <id>
  const c = await ctx();
  const p = await c.newPage();
  await p.goto(`${LIVE}/app/sites/northwind/decisions/${process.argv[3]}`, { waitUntil: "networkidle" });
  await shot(p, "decision", { title: "h1", summary: "dl", checks: "#checks", checksList: "section[aria-labelledby=checks] ol", who: "section[aria-labelledby=who]" });
  meta.decision.decisionId = process.argv[3];
  await c.close();
} else if (MODE === "age-before" || MODE === "age-after") {
  // The age loop for Ada's owner account, in two passes around the owner's own Browser Wallet proof:
  //   node scripts/capture.mjs age-before   # Ada refused, with the link for her owner to prove it
  //   (the owner approves the proof in their Browser Wallet, from that link)
  //   node scripts/capture.mjs age-after    # the same request allowed, and /evidence showing all three steps
  const c = await ctx();
  const p = await c.newPage();
  await p.goto(LIVE + "/try", { waitUntil: "networkidle" });
  const btn = p.getByRole("button", { name: "Send Ada to the 18+ shelf" });
  await btn.click();
  await p.getByText(/^Done: \d+/).waitFor({ timeout: 180000 });
  await p.waitForTimeout(800);
  const ageRow = p.locator("#stream ~ div ol > li", { hasText: "18+" }).last();
  if (MODE === "age-before") {
    const proofLink = ageRow.getByRole("link", { name: /Prove it with the owner account/ });
    if (!(await proofLink.count())) throw new Error(`Ada wasn't refused for the age check: ${await ageRow.innerText()}`);
    await shot(p, "try-age-refused", { btn, stream: "#stream", row: ageRow, proofLink });
    meta["try-age-refused"].proofUrl = await proofLink.getAttribute("href");
  } else {
    if (await ageRow.getByRole("link", { name: /Prove it with the owner account/ }).count())
      throw new Error("Ada is still refused: the owner account hasn't proved it is 18 or older yet.");
    await shot(p, "try-age-allowed", { btn, stream: "#stream", row: ageRow });
    await p.goto(LIVE + "/evidence#identity", { waitUntil: "networkidle" });
    const card = (t) => p.locator("#identity .panel", { hasText: t }).first();
    if (!(await card("3 · Same owner account, allowed").count())) throw new Error("/evidence doesn't show the full age loop yet.");
    await shot(p, "evidence-age", {
      section: "#identity",
      refused: card("1 · Refused until proven"),
      proof: card("Zero-knowledge age proof accepted"),
      allowed: card("3 · Same owner account, allowed"),
    });
  }
  await c.close();
} else {
  const c = await ctx(process.env.OWNER_COOKIE, LOCAL);
  const p = await c.newPage();
  await p.goto(LOCAL + "/app/owner", { waitUntil: "networkidle" });
  await shot(p, "owner", { title: "h1", agentCard: "#agents-h ~ ul li", proof: "#proof-h", addAgent: p.getByRole("heading", { name: "Add an agent" }), step1: p.getByText("The agent's key", { exact: true }) });
  await c.close();
}

await writeFile(metaFile, JSON.stringify(meta, null, 2));
await browser.close();
