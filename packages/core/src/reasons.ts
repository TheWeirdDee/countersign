export const REASON_DOC_BASE = "https://github.com/TheWeirdDee/countersign/blob/main/docs/reference/reason-codes.md";

/** Reason codes and their problem+json copy (PRD §7.4). Copy is exact; placeholders are filled by `problemFor`. */
export const REASONS = {
  ok: { title: "Verified", detail: "Every check passed.", status: 200 },
  unsigned: {
    title: "Signed request required",
    detail:
      "This page only accepts signed agent requests. Sign with Web Bot Auth and register your agent with Concordium.",
    status: 403,
  },
  malformed_signature: {
    title: "Signature headers malformed",
    detail: "The Signature, Signature-Input or Signature-Agent header could not be parsed.",
    status: 403,
  },
  unsupported_alg: { title: "Signature algorithm not accepted", detail: "This site accepts ed25519 signatures only.", status: 403 },
  tag_mismatch: { title: "Wrong signature tag", detail: 'The signature\'s tag must be "web-bot-auth".', status: 403 },
  missing_component: {
    title: "Signature doesn't cover the request",
    detail: "The signature must cover @authority, @method, @path and signature-agent.",
    status: 403,
  },
  signature_agent_invalid: {
    title: "Signature-Agent not usable",
    detail: "Signature-Agent must be an https URL in dictionary form, keyed to the signature label.",
    status: 403,
  },
  expired: { title: "Signature expired", detail: "The signature's expires time has passed. Sign again.", status: 403 },
  not_yet_valid: {
    title: "Signature from the future",
    detail: "The signature's created time is ahead of this server's clock by more than 5 seconds.",
    status: 403,
  },
  validity_too_long: {
    title: "Signature valid for too long",
    detail: "This site accepts signatures valid for at most {max} seconds.",
    status: 403,
  },
  nonce_missing: { title: "Nonce required", detail: "Include a nonce so this request can't be replayed.", status: 403 },
  replayed: { title: "Request already seen", detail: "This signature and nonce were already used. Sign a fresh request.", status: 429 },
  directory_unreachable: { title: "Key directory unreachable", detail: "We couldn't fetch your key directory at {url}.", status: 403 },
  directory_invalid: {
    title: "Key directory invalid",
    detail: "Your key directory isn't a valid JWK Set served as application/http-message-signatures-directory+json.",
    status: 403,
  },
  directory_signature_invalid: {
    title: "Key directory signature invalid",
    detail:
      'Your key directory response must be signed (tag "http-message-signatures-directory") with a valid Content-Digest.',
    status: 403,
  },
  key_not_in_directory: {
    title: "Key not in directory",
    detail: "The keyid in the signature isn't in your published key directory.",
    status: 403,
  },
  bad_signature: { title: "Signature doesn't verify", detail: "The signature does not match this request.", status: 403 },
  unbound_key: {
    title: "Key not linked to a verified owner",
    detail: "This key isn't bound to any Concordium account. Bind it with CIS-8 in Countersign's agent setup.",
    status: 403,
  },
  no_agent: {
    title: "No registered agent for this key",
    detail: "No Concordium Agent Registry entry references this key.",
    status: 403,
  },
  owner_mismatch: {
    title: "Agent changed hands",
    detail: "The agent's current owner isn't the account that bound this key. The owner must re-bind the key.",
    status: 403,
  },
  agent_revoked: { title: "Agent revoked", detail: "This agent's registry entry is revoked.", status: 403 },
  card_unreachable: {
    title: "Agent Card unreachable",
    detail: "We couldn't fetch the Agent Card at the agent's registered URL.",
    status: 403,
  },
  card_mismatch: {
    title: "Agent Card changed",
    detail: "The Agent Card's SHA-256 doesn't match the hash anchored on Concordium.",
    status: 403,
  },
  card_signature_agent_mismatch: {
    title: "Agent Card doesn't name this key directory",
    detail: 'The Agent Card must list this Signature-Agent URL as its "web-bot-auth" service.',
    status: 403,
  },
  badge_invalid: { title: "Badge not valid", detail: "The Verified by Concordium badge check failed for this agent.", status: 403 },
  registry_unavailable: {
    title: "Couldn't reach Concordium",
    detail: "Concordium testnet didn't answer in time. Try again shortly.",
    status: 503,
  },
  owner_banned: {
    title: "Owner blocked",
    detail: "This site has blocked the owner of this agent, and all their agents. Reason: {reason}.",
    status: 403,
  },
  rate_limited: {
    title: "Too many requests from this owner",
    detail: "Limit {limit} per minute across all of this owner's agents. Retry after {retry_after} s.",
    status: 429,
  },
  payment_required: {
    title: "Payment required",
    detail: "This endpoint costs {amount} {asset} per request, paid with x402 on Concordium.",
    status: 402,
  },
  payment_invalid: { title: "Payment not accepted", detail: "The payment didn't match the requirements: {why}.", status: 402 },
  payment_failed: { title: "Payment didn't settle", detail: "The payment couldn't be settled on Concordium: {why}.", status: 402 },
  payer_not_agent_wallet: {
    title: "Payment from the wrong account",
    detail: "The payment must come from this agent's registered agentWallet, {wallet_short}.",
    status: 402,
  },
  attribute_required: {
    title: "Owner proof needed",
    detail: "This page needs the agent's owner to prove: {attribute}. The owner can do this once at {proof_url}.",
    status: 403,
  },
  rule_blocked: { title: "Blocked by site rule", detail: 'This site\'s rule "{rule_name}" blocks this request.', status: 403 },
} as const;

export type ReasonCode = keyof typeof REASONS;

/** Reasons that mean "signature presented but a check failed" (PRD §13.2). */
export const UNVERIFIED_REASONS: ReadonlySet<ReasonCode> = new Set(["unsigned", "registry_unavailable", "directory_unreachable"]);

export function fill(template: string, vars: Record<string, string | number | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined ? m : String(vars[k])));
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
  reason: ReasonCode;
  decision?: string;
  [k: string]: unknown;
}

export function problemFor(
  reason: ReasonCode,
  vars: Record<string, string | number | undefined> = {},
  extra: Record<string, unknown> = {},
): Problem {
  const r = REASONS[reason];
  return {
    type: `${REASON_DOC_BASE}#${reason}`,
    title: r.title,
    status: r.status,
    detail: fill(r.detail, vars),
    reason,
    ...extra,
  };
}
