import "server-only";
import { jwkThumbprint, McpClient, McpRegistryReader, DEFAULT_MCP_URL, publicKeyHex, signRequest, networkFromEnv, uuidv7, type Ed25519PublicJwk } from "@countersign/core";
import { q, q1 } from "@countersign/db";
import { STORE_URL, DEMO_SITE, ADA_QUOTES_SITE, BAN_SITE } from "@/lib/site-url";
import { agentFetch, agentKey, AGENT_HOST, DISPLAY, SIGNATURE_AGENT, type DemoAgent } from "./agents";

import { assessRun, DEFAULT_GOAL, retryOnceIfUnavailable, SCENARIOS, type Scenario, type StepResult } from "./types";

/** The Concordium network this deployment reads (CONCORDIUM_NETWORK; testnet by default). */
const NET = networkFromEnv();
export { SCENARIOS, type Scenario, type StepResult };

/** Parse `Countersign-Result: outcome="…", action="…", …`. */
export function parseResult(h: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  for (const m of h.matchAll(/([a-z_]+)="([^"]*)"/g)) out[m[1]!] = m[2]!;
  return out;
}

const reader = () => new McpRegistryReader(NET, new McpClient(process.env.CONCORDIUM_MCP_URL ?? DEFAULT_MCP_URL));

/** Ada's public facts, read from public sources only: her key directory and the registry. */
async function adaPublic() {
  const dir = (await (await fetch(SIGNATURE_AGENT("ada"), { cache: "no-store" })).json()) as { keys: Ed25519PublicJwk[] };
  const jwk = dir.keys[0];
  if (!jwk) throw new Error("Ada's key directory has no keys");
  const keyid = await jwkThumbprint(jwk);
  const agent = await reader().agentByExternalReference({ namespace: NET.keyNamespace, key_type: "ed25519", public_key_hex: publicKeyHex(jwk) });
  return { keyid, badge: agent?.tokenAddress ?? null };
}

/** "Badge lookup only": accepts any request that names a valid badge. This is the comparison baseline. */
async function badgeLookupOnly(badge: string | null): Promise<StepResult["baseline"]> {
  if (!badge) return { verdict: "refused", detail: "No badge presented" };
  const r = await reader().checkBadge(badge);
  return r.ok ? { verdict: "allowed", detail: `check_badge(${badge}) → badge_valid: true` } : { verdict: "refused", detail: r.detail };
}

async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t = performance.now();
  const v = await fn();
  return [v, Math.round(performance.now() - t)];
}

function fromResponse(base: Omit<StepResult, "status" | "ms">, res: Response, ms: number, site = DEMO_SITE): StepResult {
  const r = parseResult(res.headers.get("countersign-result"));
  return { ...base, site, status: res.status, ms, decisionId: r.decision, outcome: r.outcome, reason: r.reason, action: r.action, owner: r.owner };
}

async function signedGet(name: DemoAgent, path: string, label: string, pay = false, headers: Record<string, string> = {}, base = STORE_URL): Promise<StepResult> {
  // Requests to the store are decided by the demo site; requests to Ada's quote service by her own site.
  const site = base !== STORE_URL ? ADA_QUOTES_SITE : path.startsWith("/ban-demo/") ? BAN_SITE : DEMO_SITE;
  const url = `${base}${path}`;
  let payment: StepResult["payment"];
  try {
    const f = await agentFetch(name, { pay, onPayment: (p) => void (payment = { transaction: p.transaction, amount: p.amount, asset: p.asset, payer: p.payer, payTo: p.payTo }) });
    const [res, ms] = await timed(() => f(url, { headers }));
    const step = { ...fromResponse({ agent: DISPLAY[name], label, request: `GET ${path}` }, res, ms, site), payment };
    if (step.reason === "attribute_required") {
      const body = (await res.clone().json().catch(() => ({}))) as { proof_url?: string };
      if (body.proof_url) step.proofUrl = body.proof_url;
    }
    return step;
  } catch (e) {
    return { agent: DISPLAY[name], label, request: `GET ${path}`, site, status: null, ms: 0, error: (e as Error).message };
  }
}

/** The impostor signs with its own key but claims Ada's Signature-Agent and key id. */
async function impostorGet(path: string, ada: { keyid: string; badge: string | null }): Promise<StepResult> {
  const url = `${STORE_URL}${path}`;
  const own = agentKey("evil");
  const badgeHeader: Record<string, string> = ada.badge ? { "x-agent-badge": ada.badge } : {};
  const headers = { ...badgeHeader, ...(await signRequest({ method: "GET", url, headers: badgeHeader }, { key: { ...own, kid: ada.keyid }, signatureAgent: SIGNATURE_AGENT("ada"), validitySeconds: 60 })) };
  const [res, ms] = await timed(() => fetch(url, { headers, cache: "no-store" }));
  return fromResponse({ agent: DISPLAY.evil, label: "Copies Ada's badge, directory and key id; signs with a different key", request: `GET ${path}` }, res, ms);
}

async function siteId(slug = DEMO_SITE) {
  const s = await q1<{ id: string }>("select id from sites where slug = $1", [slug]);
  if (!s) throw new Error(`The demo site "${slug}" isn't set up yet`);
  return s.id;
}

async function ownerOf(name: DemoAgent): Promise<string> {
  const dir = (await (await fetch(SIGNATURE_AGENT(name), { cache: "no-store" })).json()) as { keys: Ed25519PublicJwk[] };
  const b = await reader().ownerOfKey({ namespace: NET.keyNamespace, key_type: "ed25519", public_key_hex: publicKeyHex(dir.keys[0]!) });
  if (!b) throw new Error(`${DISPLAY[name]}'s key isn't bound to an owner yet`);
  return b.account;
}

/** One side of the comparison: the same request seen by "Badge lookup only" and by Countersign. */
export async function compareOne(who: "ada" | "evil"): Promise<StepResult> {
  const ada = await adaPublic();
  const baseline = await badgeLookupOnly(ada.badge);
  const send = () =>
    who === "ada"
      ? signedGet("ada", "/api/catalog", "Signs with her own registered key", false, ada.badge ? { "x-agent-badge": ada.badge } : {})
      : impostorGet("/api/catalog", ada);
  const step = await retryOnceIfUnavailable(send);
  return { ...step, baseline };
}

/** Another visitor's run of the same isolated scenario is in progress; nothing was sent. */
export class DemoBusyError extends Error {
  constructor() {
    super("Another visitor is running this scenario right now. It takes about 20 seconds; try again then. Nothing was sent.");
  }
}

export async function runScenario(scenario: Scenario, ipHash: string | null, onStep: (s: StepResult) => void = () => {}, goal?: string): Promise<{ runId: string; steps: StepResult[] }> {
  const runId = uuidv7();
  if (scenario === "ban") {
    // One ban run at a time (unique index on running ban runs): close a run a crash left open, then claim the slot.
    await q("update demo_runs set status = 'failed', finished_at = now() where scenario = 'ban' and status = 'running' and started_at < now() - interval '3 minutes'");
  }
  try {
    await q("insert into demo_runs (id, scenario, ip_hash, status) values ($1,$2,$3,'running')", [runId, scenario, ipHash]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new DemoBusyError();
    throw e;
  }
  const steps: StepResult[] = [];
  const push = (s: StepResult) => {
    steps.push(s);
    onStep(s);
  };
  try {
    if (scenario === "compare") {
      push(await compareOne("ada"));
      push(await compareOne("evil"));
    } else if (scenario === "pay") {
      push(await signedGet("ada", "/api/stock?sku=NW-1001", "Pays the x402 price from her registered agent wallet", true));
      // The other direction: Ada is paid. Cleo buys a quote from Ada's own Countersign-protected service.
      push(await signedGet("cleo", "/quote?sku=NW-1021&qty=10", "Buys a quote from Ada; pays Ada's agent wallet", true, {}, AGENT_HOST("ada")));
    } else if (scenario === "age") {
      // The store's /restricted rule needs the owner's ageOver18 proof (Concordium ID, zero knowledge).
      push(await signedGet("ada", "/restricted", "Asks for an 18+ product"));
    } else if (scenario === "plan") {
      const { runAdaPlanner } = await import("./ada-llm");
      await runAdaPlanner((goal || DEFAULT_GOAL).slice(0, 300), push);
    } else if (scenario === "ban") {
      // This scenario runs on its own site (northwind-ban, served by the store under /ban-demo/), so the block and
      // the rate-limit usage never touch the main store that other visitors and the comparison use. It still lifts
      // its block and clears its buckets when it ends; the decisions stay in that site's record.
      const path = "/ban-demo/api/catalog";
      try {
        const owner = await ownerOf("bram");
        const ownerA = `owner account ${owner.slice(0, 4)}…${owner.slice(-4)}`;
        const as = (name: string) => (s: StepResult) => ({ ...s, agent: name });
        const bram = as(`Bram (${ownerA})`);
        for (let n = 1; n <= 6; n++) push(bram(await signedGet("bram", path, `Bram scrapes: request ${n} of 6`)));
        const sid = await siteId(BAN_SITE);
        await q(
          "insert into bans (id, site_id, owner_account, reason, created_by) values ($1,$2,$3,$4,'demo') on conflict (site_id, owner_account) where lifted_at is null do nothing",
          [uuidv7(), sid, owner, "Scraping too fast (Try it demo)"],
        );
        push(bram(await signedGet("bram", path, `After ${ownerA} is blocked`)));
        push(as(`Ada (${ownerA}, same as Bram)`)(await signedGet("ada", path, "Different agent, same blocked owner account")));
        push(as("Cleo (a different owner account)")(await signedGet("cleo", path, "Different owner account, not blocked")));
      } finally {
        await resetDemo(BAN_SITE);
      }
    }
    await q("update demo_runs set status = 'done', detail = $2, finished_at = now() where id = $1", [runId, JSON.stringify({ steps, ...assessRun(scenario, steps) })]);
  } catch (e) {
    await q("update demo_runs set status = 'failed', detail = $2, finished_at = now() where id = $1", [runId, JSON.stringify({ steps, error: (e as Error).message })]);
    throw e;
  }
  return { runId, steps };
}

/** Reset: lift demo bans and clear rate buckets on the demo site. Decisions stay; the record is append-only. */
export async function resetDemo(slug = DEMO_SITE) {
  const sid = await siteId(slug);
  await q("update bans set lifted_at = now(), lifted_by = 'demo-reset' where site_id = $1 and created_by = 'demo' and lifted_at is null", [sid]);
  await q("delete from rate_buckets where site_id = $1", [sid]);
}

/** Simple abuse guard: at most 20 runs per IP hash per 10 minutes, 300 per day overall. */
export async function demoAllowed(ipHash: string | null) {
  const r = await q1<{ mine: string; day: string }>(
    `select count(*) filter (where ip_hash = $1 and started_at > now() - interval '10 minutes')::text as mine,
            count(*) filter (where started_at > now() - interval '1 day')::text as day from demo_runs`,
    [ipHash],
  );
  return Number(r?.mine ?? 0) < 20 && Number(r?.day ?? 0) < 300;
}

export { AGENT_HOST };
