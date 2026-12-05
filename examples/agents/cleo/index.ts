/** Cleo (a different owner): buys a quote from Ada's own Countersign-protected endpoint, paying Ada 0.02 CCD. */
import { agent, host, show } from "@countersign/example-agents-shared";

const f = await agent("cleo", { pay: true });
await show("GET ada/quote?sku=NW-1021&qty=10 (paid)", await f(`${host("ada")}/quote?sku=NW-1021&qty=10`, { maxPrice: "0.05" }));
