import type { Ed25519PrivateJwk } from "@countersign/core";

export const AGENT_NAMES = ["ada", "bram", "cleo", "evil"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

/** Private JWKs come from env (Vercel secret store / local .env), never from the repo. */
export function agentKey(name: AgentName): Ed25519PrivateJwk | undefined {
  const raw = process.env[`${name.toUpperCase()}_AGENT_JWK`];
  if (!raw) return undefined;
  return JSON.parse(raw) as Ed25519PrivateJwk;
}

/**
 * Which agent a request is for: by hostname (`ada-countersign.vercel.app`, `ada.example.org`) or, for local dev,
 * by a `/agents/<name>` path prefix.
 */
export function agentFor(host: string, path: string): { name: AgentName; rest: string } | undefined {
  const m = path.match(/^\/agents\/([a-z]+)(\/.*)?$/);
  if (m && (AGENT_NAMES as readonly string[]).includes(m[1]!)) return { name: m[1] as AgentName, rest: m[2] ?? "/" };
  const label = host.split(".")[0]!.split("-")[0]!;
  if ((AGENT_NAMES as readonly string[]).includes(label)) return { name: label as AgentName, rest: path };
  return undefined;
}
