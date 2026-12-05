# Example agents

Four small agents that call the live demo store on Concordium testnet. Each one is a few lines on top of `@countersign/agent`.

| Agent | What it shows | Run |
|---|---|---|
| `ada` | Verified request, then a paid stock check (x402, 0.01 CCD) | `pnpm --filter @countersign/example-agent-ada start` |
| `bram` | Rate limit per owner: 5 catalogue reads a minute across all of the owner's agents (Ada counts too), then 429 | `pnpm --filter @countersign/example-agent-bram start` |
| `cleo` | A second owner's agent paying Ada's own protected `/quote` endpoint | `pnpm --filter @countersign/example-agent-cleo start` |
| `impostor` | Copies Ada's directory, key id and badge, signs with its own key: refused | `pnpm --filter @countersign/example-agent-impostor start` |

They read keys and wallets from the repository's `.env.local`, or from the gitignored `.countersign/` folder (`agents/<name>.jwk`, `wallets/owner-a.json`, `wallets/owner-b.json`):

- `ADA_AGENT_JWK`, `BRAM_AGENT_JWK`, `CLEO_AGENT_JWK`, `EVIL_AGENT_JWK`
- `ADA_WALLET_ACCOUNT` / `ADA_WALLET_KEY`, `CLEO_WALLET_ACCOUNT` / `CLEO_WALLET_KEY`
- optional `ADA_TOKEN_ADDRESS`, for the badge header

Ada, Bram and Cleo are registered on testnet, so only the holders of their keys can run them as those agents. To run your own agent, register it with `pnpm countersign setup` ([quickstart](../../docs/quickstart-agent.md)), then change the names in `shared/agent.ts`.
