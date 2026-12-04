import type { Outcome } from "./pipeline";
import type { ReasonCode } from "./reasons";

export type RuleAction =
  | { type: "allow" }
  | { type: "block" }
  | { type: "charge"; amount: string; asset: string; requireAgentWallet?: boolean }
  | { type: "rate_limit"; perMinute: number }
  | { type: "require_attribute"; attribute: string };

export interface RuleMatch {
  methods?: string[];
  /** Path globs: `*` matches within one segment, `**` across segments. */
  paths?: string[];
  outcomes?: Outcome[];
  owners?: string[];
  agents?: string[];
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  match: RuleMatch;
  action: RuleAction;
}

export type UnsignedDefault = "browse_only" | "block";

export interface PolicyInput {
  method: string;
  path: string;
  outcome: Outcome;
  reason: ReasonCode;
  owner?: string;
  agentToken?: string;
}

export interface PolicyResult {
  action: RuleAction;
  ruleId?: string;
  ruleName: string;
  /** Set when the fixed ban rule matched. */
  ban?: { reason: string };
}

export const BAN_RULE_NAME = "Blocked owners";
export const DEFAULT_RULE_NAME = "Site default";

export function globToRegExp(glob: string): RegExp {
  let re = "^";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
      } else re += "[^/]*";
    } else re += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(re + "$");
}

export function ruleMatches(rule: Rule, input: PolicyInput): boolean {
  const m = rule.match;
  if (!rule.enabled) return false;
  if (m.methods?.length && !m.methods.map((x) => x.toUpperCase()).includes(input.method.toUpperCase())) return false;
  if (m.paths?.length && !m.paths.some((p) => globToRegExp(p).test(input.path))) return false;
  if (m.outcomes?.length && !m.outcomes.includes(input.outcome)) return false;
  if (m.owners?.length && (!input.owner || !m.owners.includes(input.owner))) return false;
  if (m.agents?.length && (!input.agentToken || !m.agents.includes(input.agentToken))) return false;
  return true;
}

/**
 * Evaluate policy (PRD §13 step 9): the fixed ban rule, then site rules top to bottom (first match wins), then the default.
 * Bans apply only to requests whose owner was resolved: unsigned and invalid requests have no owner.
 */
export function evaluatePolicy(
  input: PolicyInput,
  rules: Rule[],
  opts: { unsignedDefault: UnsignedDefault; bannedOwners: Map<string, string> },
): PolicyResult {
  if (input.outcome === "verified" && input.owner && opts.bannedOwners.has(input.owner))
    return { action: { type: "block" }, ruleName: BAN_RULE_NAME, ban: { reason: opts.bannedOwners.get(input.owner)! } };
  for (const r of rules) if (ruleMatches(r, input)) return { action: r.action, ruleId: r.id, ruleName: r.name };
  if (input.outcome === "verified") return { action: { type: "allow" }, ruleName: DEFAULT_RULE_NAME };
  if (input.outcome === "unverified" && input.reason === "unsigned") {
    const browse = opts.unsignedDefault === "browse_only" && ["GET", "HEAD"].includes(input.method.toUpperCase());
    return { action: browse ? { type: "allow" } : { type: "block" }, ruleName: DEFAULT_RULE_NAME };
  }
  return { action: { type: "block" }, ruleName: DEFAULT_RULE_NAME };
}

export function actionLabel(a: RuleAction): string {
  switch (a.type) {
    case "allow":
      return "Allow";
    case "block":
      return "Block";
    case "charge":
      return `Charge ${a.amount} ${a.asset}`;
    case "rate_limit":
      return `Rate limit ${a.perMinute}/min per owner`;
    case "require_attribute":
      return `Require owner proof ${a.attribute}`;
  }
}

export interface RuleValidationError {
  field: string;
  message: string;
}
export function validateRule(r: Omit<Rule, "id">, opts: { hasPayTo: boolean }): RuleValidationError[] {
  const errs: RuleValidationError[] = [];
  if (!r.name.trim()) errs.push({ field: "name", message: "Give the rule a name" });
  for (const p of r.match.paths ?? []) if (!p.startsWith("/")) errs.push({ field: "paths", message: "Path must start with /" });
  if (r.match.methods && r.match.methods.length === 0) errs.push({ field: "methods", message: "Pick at least one method" });
  if (r.action.type === "charge") {
    if (!(Number(r.action.amount) > 0)) errs.push({ field: "amount", message: "Amount must be greater than 0" });
    if (!opts.hasPayTo) errs.push({ field: "action", message: "Charge needs a payTo account in Settings" });
  }
  if (r.action.type === "rate_limit" && !(r.action.perMinute >= 1)) errs.push({ field: "perMinute", message: "Limit must be at least 1 per minute" });
  return errs;
}

export interface DryRunRow {
  method: string;
  path: string;
  outcome: Outcome;
  reason: ReasonCode;
  owner?: string;
  agentToken?: string;
  actionType: RuleAction["type"];
}
export interface DryRunReport {
  total: number;
  changed: number;
  hits: Record<string, number>;
}
/** Apply draft rules to past decisions and report per-rule hits and how many actions would change (F5 AC3). */
export function dryRun(rows: DryRunRow[], draft: Rule[], opts: { unsignedDefault: UnsignedDefault; bannedOwners: Map<string, string> }): DryRunReport {
  const hits: Record<string, number> = {};
  let changed = 0;
  for (const row of rows) {
    const r = evaluatePolicy(row, draft, opts);
    hits[r.ruleName] = (hits[r.ruleName] ?? 0) + 1;
    if (r.action.type !== row.actionType) changed++;
  }
  return { total: rows.length, changed, hits };
}
