/** Bram: reads the catalogue too fast. The store allows each owner 5 catalogue reads a minute, across all their agents (Ada shares Bram's owner). */
import { agent, show, STORE } from "@countersign/example-agents-shared";

const f = await agent("bram");
for (let i = 1; i <= 7; i++) await show(`GET /api/catalog #${i}`, await f(`${STORE}/api/catalog`));
