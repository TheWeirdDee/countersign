/** Ada: reads the catalogue, then pays 0.01 CCD (x402) for a live stock check. */
import { agent, show, STORE } from "@countersign/example-agents-shared";

const f = await agent("ada", { pay: true });
await show("GET /api/catalog", await f(`${STORE}/api/catalog`));
await show("GET /api/stock?sku=NW-1001 (paid)", await f(`${STORE}/api/stock?sku=NW-1001`, { maxPrice: "0.05" }));
