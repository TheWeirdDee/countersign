# Countersign demo video: script

Length: 2:25, at most 3 minutes. 1920×1080, 30 fps, narrated (Cartesia), captions burned in.
Style: dark, calm, Apple-like. Kinetic type for the open and close; real screens for everything else, moved with slow camera zooms and pans, a cursor where something is clicked, an underline or spotlight on the one thing that matters in each shot. No music bed over the voice, or a very quiet one.

Every screen is real. Live screens are captured from https://countersign-live.vercel.app on Concordium testnet and labelled **Live · Concordium testnet**. The signed-in owner page is the same build captured locally and labelled **Same build, recorded locally**. Nothing is mocked; numbers come from the live run or from RESULTS.md.

The narration below is the exact text sent to the voice and shown as captions.

---

## 1. What Countersign does (0:00–0:13)

**On screen:** black. Kinetic type, line by line: "AI agents are calling your API." → "Some are your customers'." → "Some are scrapers." Then the Countersign logo and "Let verified agents in."

**Narration (the opening line):**
> Countersign lets any website or API decide which AI agents to let in, charge, or block, by the verified person who answers for each one. It runs on Concordium.

## 2. The problem (0:13–0:24)

**On screen:** the landing page's "The problem" section. Camera eases in. Underline draws under "A valid badge doesn't prove who sent the request." Spotlight on the *Badge lookup only* card, then on the *Countersign* card.

**Narration:**
> Sites block agents because they can't tell a customer's agent from a scraper. Registries help, but a badge is public. Anyone can copy it into their own requests.

## 3. Live: the copied badge (0:24–0:46)

**On screen:** /compare. Cursor moves to *Run both requests* and clicks. Results appear. Zoom to the table: the *Badge lookup only* column says allowed for both; the *Countersign* column says 200 for Ada and 403 for the impostor. Underline 200, then 403. Then the two summary cards: "Ada allowed", "Copied badge refused".

**Narration:**
> This is the live demo, on Concordium testnet. Ada is a registered shopping agent. The impostor copies her valid badge, her key directory and key ID, but signs with its own key. A badge lookup lets both in. Countersign checks the signature against the key bound to Ada's owner on chain. Ada gets two hundred. The copy gets four oh three.

## 4. Every request is a decision (0:46–0:59)

**On screen:** Ada's decision page (an allowed request whose checks were all read live, not from cache). Camera moves over "What happened / Why / Rule that applied", then down to the Checks list; spotlight on the seven passed checks and their sources: the agent's key directory, the Agent Registry over MCP, the Agent Card.

**Narration:**
> Every request becomes a decision you can open: what happened, why, and each check, with its source on Concordium: the key binding, the Agent Registry, the Agent Card hash.

## 5. Charge per request (0:59–1:17)

**On screen:** /try, *Pay per request*. Cursor clicks *Pay for a stock check*. The paid row appears with its three steps: "402 · 0.01 CCD", "Paid, fee sponsored", "200: allowed". Underline each step in turn. Cut to the transaction on CCDExplorer, zoom on the amount.

**Narration:**
> Rules act on the owner. This store charges for live stock. Ada gets a four oh two with a price, pays one cent of test CCD from her registered agent wallet, a sponsor covers the network fee, and the retry gets two hundred. The payment is a real transaction on Concordium.

## 6. Block the owner, not the bot (1:17–1:27)

**On screen:** /try, *Block the owner*. Rows appear: Bram scraping, then "After owner 3i86…6he is blocked: 403", "Ada (same owner as Bram): 403", "Cleo (a different owner): 200". Spotlight the two refused rows, then Cleo's.

**Narration:**
> Block one owner, and every agent they own stops. Bram and Ada share an owner, so both are refused. Cleo has a different owner, and carries on.

## 7. Age check with Concordium ID (1:27–1:46)

**On screen:** /try, *Age check with Concordium ID*. Cursor clicks *Send Ada to the 18+ shelf*. Ada's row: "403 attribute_required" with the link "Prove it with the owner account's Browser Wallet", underlined. Cut to /prove/northwind (the owner's page from that link), ring on *Prove with* the Browser Wallet. Then the same button again: Ada's row is now 200. Then /evidence, section 4: the three cards for one owner account, spotlit in turn: refused, the zero-knowledge proof, the same request allowed.

**Narration:**
> A site can also require an attribute. Ada asks for an eighteen-plus product and is refused, with a link for her owner. The owner proves it once from the Browser Wallet, with a zero-knowledge proof. Ada asks again, and she's in. The site learns yes or no, nothing else.

## 8. For agent owners (1:46–1:52)

**On screen:** /app/owner, signed in (same build, recorded locally): the agent card, then the "Add an agent" steps scroll past.

**Narration:**
> Owners sign in with the Concordium Browser Wallet and register their agents step by step.

## 9. For operators (1:52–2:03)

**On screen:** /docs, the middleware snippet; underline `app.use("/api/*", countersign(cs))`. Then a terminal card with the real output of `pnpm check` from examples/protect-hono (403, 403, 200). Then /app/sites/northwind/record: "anchored" with its transaction.

**Narration:**
> For an API, it's one middleware line. Create a site with one command, protect a route, and every decision is hash-chained, with the chain anchored on Concordium.

## 10. Under the hood, and the numbers (2:03–2:20)

**On screen:** "Under the hood" with a row of cards appearing one by one: Web Bot Auth · Concordium ID · Agent Registry (CIS-8, CIS-8004) · Sponsored x402 · MCP. Then three numbers count up: 30/30 impostors refused · 0/30 valid agents refused · 11 ms per check.

**Narration:**
> Web Bot Auth signatures, Concordium identity, the Agent Registry, and sponsored x402 payments. Measured on testnet: thirty of thirty impostors refused, no valid agent refused, eleven milliseconds per check.

## 11. Close (2:20–2:25)

**On screen:** logo, "Let verified agents in. Know who answers for them.", then countersign-live.vercel.app and github.com/TheWeirdDee/countersign.

**Narration:**
> Countersign. Let verified agents in, and know who answers for them.
