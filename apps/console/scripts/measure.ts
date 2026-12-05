/**
 * Run the live measurement locally and write RESULTS.md and src/generated/results.json.
 *   node --env-file=… --import tsx scripts/measure.ts
 * Needs {ADA,BRAM,CLEO,EVIL}_AGENT_JWK and ADA_WALLET_KEY / CLEO_WALLET_KEY (or OWNER_A_KEY / OWNER_B_KEY).
 */
import { writeFileSync } from "node:fs";
import { measure } from "../src/lib/measure";

const { results, markdown } = await measure({ rounds: Number(process.env.ROUNDS ?? 10), log: console.log });
writeFileSync("src/generated/results.json", JSON.stringify(results, null, 2) + "\n");
writeFileSync("../../RESULTS.md", markdown);
console.log(JSON.stringify({ impostor: results.impostor, valid: results.valid, warmP50Ms: results.warmP50Ms }));
