/** Regenerates docs/reference/reason-codes.md from packages/core/src/reasons.ts (the single source). */
import { writeFileSync } from "node:fs";
import { REASONS, UNVERIFIED_REASONS } from "../packages/core/src/reasons";

const rows = Object.entries(REASONS).filter(([k]) => k !== "ok");
const out = `# Reason codes

Every refusal Countersign sends is \`application/problem+json\` (RFC 9457) with these members:

| Member | Meaning |
|---|---|
| \`type\` | A link to the reason's section below |
| \`title\`, \`detail\` | Human-readable copy (exact strings below; \`{placeholders}\` are filled per request) |
| \`status\` | The HTTP status |
| \`reason\` | The stable machine-readable code |
| \`decision\` | The decision id, for support and the site's record |

Responses also carry \`Countersign-Result: outcome="…", action="…", reason="…", decision="…"\` (plus \`owner\` and \`agent\` once known).
Agents should branch on \`reason\`, never on the copy.

Outcomes: **verified** (every check passed), **invalid** (a check failed), **unverified** (no signature, or the check couldn't complete: ${[...UNVERIFIED_REASONS].map((r) => `\`${r}\``).join(", ")}).

${rows
  .map(([code, r]) => `### ${code}\n\n**${r.title}** · HTTP ${r.status}\n\n> ${r.detail}\n`)
  .join("\n")}
_Generated from \`packages/core/src/reasons.ts\` by \`scripts/gen-reason-codes.ts\`._
`;
writeFileSync("docs/reference/reason-codes.md", out);
console.log(`${rows.length} reasons`);
