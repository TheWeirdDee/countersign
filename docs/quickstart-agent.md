# Quickstart: set up an agent

This guide gives your agent a verifiable owner on Concordium testnet, so sites running Countersign can let it in, charge it or hold you to account. Run the commands from a clone of this repository; the packages are not on npm yet.

## You need

- An owner account on Concordium testnet with an identity. Install the Concordium Browser Wallet, create a testnet identity and account, request test CCD in the wallet, and export the account. The CLI accepts a Browser Wallet export, or a JSON file `{ "address": "...", "signKeyHex": "..." }`. Keep it out of any repository.
- A host you control for two public files: the key directory and the Agent Card.

## 1. Create the key

```
pnpm countersign init --name my-agent
```

This writes `.countersign/agents/my-agent.jwk` (file mode 0600). The private key never leaves your machine.

## 2. Publish the key directory

Serve the signed directory at `https://my-agent.example/.well-known/http-message-signatures-directory`. `buildDirectoryResponse()` from `@countersign/agent` produces the exact response, including the directory's own signature. [`apps/agent-host/src/app.ts`](../apps/agent-host/src/app.ts) is a working example.

## 3. Bind, register and badge

```
pnpm countersign setup --name my-agent --owner ./owner-wallet.json \
  --signature-agent https://my-agent.example/.well-known/http-message-signatures-directory \
  --card-url https://my-agent.example/.well-known/agent-card.json --card-out ./agent-card.ts
```

`setup` writes the Agent Card's exact bytes to `--card-out` as a TypeScript module (`export default "…"`), then waits for `--card-url` to serve them. If they aren't served in time, deploy them and run the same command again. In order, it will:

1. bind the key to your account (CIS-8 `<12801,0>`, namespace `solana:testnet`);
2. register the agent (CIS-8004 `<12802,0>`), with the card URI and its hash;
3. set the agent's payment wallet (`--agent-wallet`, default: the owner account);
4. check the badge.

The first three are testnet transactions, and each hash is printed. You can look it up at `https://ccdexplorer.io/testnet/transaction/<hash>`. Running it again is safe: every step reads the chain first and is skipped if it's already done.

Check the result at [countersign-live.vercel.app/app/agents](https://countersign-live.vercel.app/app/agents).

### Or in the browser

[Your agents](https://countersign-live.vercel.app/app/owner) does steps 1 and 3 with the Concordium Browser Wallet: sign in with a signed message, create the key in the browser (it downloads as a JWK and never leaves your device), then approve the bind, register and pin-card transactions in your wallet. Each payload is built by the Agent Registry for your account and checked against the contract's schema before your wallet sees it. You still publish the key directory and Agent Card on your own host, and setting the payment wallet stays a CLI step (`pnpm countersign setup` skips everything already done). The same page lists your agents with a live badge check and every refusal of them in the last 7 days.

## 4. Sign requests

```ts
import { createSignedFetch } from "@countersign/agent";
import { concordiumPaymentScheme } from "@countersign/agent/pay";
import { loadAgentKey, loadWalletFile } from "@countersign/agent/node";

const f = createSignedFetch({
  key: await loadAgentKey(".countersign/agents/my-agent.jwk"),
  signatureAgent: "https://my-agent.example/.well-known/http-message-signatures-directory",
  payments: {
    scheme: concordiumPaymentScheme(await loadWalletFile("./agent-wallet.json")),
    budget: { maxPerRequest: { CCD: "0.05" }, maxPerDay: { CCD: "2" } },
  },
  onRefusal: (e) => console.warn(e.reason, e.detail),
});
const res = await f("https://northwind-countersign.vercel.app/api/stock?sku=NW-1001");
```

If a price is above your limits, the SDK refuses it before signing anything.

From the shell: `pnpm countersign fetch <url> --name my-agent --signature-agent <url> [--pay-wallet <file>] [--max-price 0.05]`.

## 5. From an MCP client

[`packages/mcp`](../packages/mcp/src/server.ts) is a stdio MCP server with one tool, `countersigned_fetch`:

```json
{ "command": "npx", "args": ["tsx", "packages/mcp/src/server.ts"],
  "env": { "COUNTERSIGN_KEY_FILE": ".countersign/agents/my-agent.jwk",
           "COUNTERSIGN_SIGNATURE_AGENT": "https://my-agent.example/.well-known/http-message-signatures-directory",
           "COUNTERSIGN_WALLET_FILE": "./agent-wallet.json" } }
```
