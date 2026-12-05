# MCP server reference

`packages/mcp` is a stdio MCP server with one tool, `countersigned_fetch`. It signs each request with the agent's Web Bot Auth key and pays x402 prices from the agent's wallet within a budget.

## Configuration

| Variable | Required | Meaning |
|---|---|---|
| `COUNTERSIGN_KEY_FILE` | yes | Path to the agent's private Ed25519 JWK (`pnpm countersign init`) |
| `COUNTERSIGN_SIGNATURE_AGENT` | yes | The agent's key directory URL |
| `COUNTERSIGN_WALLET_FILE` | no | Wallet export or `{ "address", "signKeyHex" }` file; turns on x402 payments |
| `COUNTERSIGN_MAX_PER_REQUEST` | no | Per-request cap per asset, display units (default `0.05`) |
| `COUNTERSIGN_MAX_PER_DAY` | no | Per-day cap per asset (default `1`) |

## Checked with MCP Inspector

On 5 December 2026, with `@modelcontextprotocol/inspector --cli`, against the live demo store on Concordium testnet:

```
npx @modelcontextprotocol/inspector --cli npx tsx packages/mcp/src/server.ts \
  -e COUNTERSIGN_KEY_FILE=.countersign/agents/ada.jwk \
  -e COUNTERSIGN_WALLET_FILE=.countersign/wallets/owner-a.json \
  -e COUNTERSIGN_SIGNATURE_AGENT=https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory \
  --method tools/call --tool-name countersigned_fetch \
  --tool-arg url=https://northwind-countersign.vercel.app/api/stock?sku=NW-1023 --tool-arg max_price=0.05
```

| Call | Result |
|---|---|
| `tools/list` | one tool, `countersigned_fetch` (schema below) |
| `countersigned_fetch` `/api/catalog` | 200, `outcome="verified"`, owner `3i86D8Zw…s6he`, agent token `JyP9YAsznGhbNXF2XfUQg` |
| `countersigned_fetch` `/api/stock?sku=NW-1023`, `max_price=0.05` | 200 after paying 0.01 CCD: [transaction `0cd24980…`](https://ccdexplorer.io/testnet/transaction/0cd2498029f3e1040997a750c7121628e08ccf1fcec48b69bf99fc02d275fe68) |

## `tools/list` snapshot

```json
{
  "tools": [
    {
      "name": "countersigned_fetch",
      "title": "Countersigned fetch",
      "description": "HTTP request signed with this agent's Web Bot Auth key, so sites running Countersign can verify the agent's owner on Concordium. If the site asks for an x402 payment and a wallet is configured, it pays within the budget (refusing prices above max_price or the configured limits). Refusals come back with a machine-readable `reason` (see Countersign reason codes).",
      "inputSchema": {
        "type": "object",
        "properties": {
          "url": {
            "type": "string",
            "format": "uri",
            "description": "https URL to call"
          },
          "method": {
            "default": "GET",
            "type": "string",
            "enum": [
              "GET",
              "HEAD",
              "POST",
              "PUT",
              "PATCH",
              "DELETE"
            ]
          },
          "headers": {
            "description": "Extra request headers",
            "type": "object",
            "propertyNames": {
              "type": "string"
            },
            "additionalProperties": {
              "type": "string"
            }
          },
          "body": {
            "description": "Request body (sent as-is; bound to the signature by Content-Digest)",
            "type": "string"
          },
          "max_price": {
            "description": "Highest price to pay for this one call, in the asset's display units",
            "type": "string"
          }
        },
        "required": [
          "url"
        ],
        "$schema": "http://json-schema.org/draft-07/schema#"
      },
      "execution": {
        "taskSupport": "forbidden"
      }
    }
  ]
}
```
