import "server-only";
import { STORE_URL, DEMO_SITE } from "@/lib/site-url";
import type { StepResult } from "./types";
import { agentFetch } from "./agents";
import { parseResult } from "./runner";

/**
 * Ada's planner: an OpenAI-compatible model (LLM_BASE_URL / LLM_MODEL / LLM_API_KEY) decides which store calls to
 * make for a shopping goal. Every tool call is a real signed request to the demo store, checked by Countersign;
 * stock checks are paid with x402 from Ada's wallet within her budget.
 */

const MAX_TURNS = 8;
const MAX_PAID_CALLS = 3;

const TOOLS = [
  { type: "function", function: { name: "get_catalog", description: "List the store's products with SKU, name, category and list price in EUR.", parameters: { type: "object", properties: {}, additionalProperties: false } } },
  {
    type: "function",
    function: {
      name: "get_stock",
      description: "Live stock for one SKU. Costs 0.01 CCD per call, paid automatically from your wallet. Use sparingly.",
      parameters: { type: "object", properties: { sku: { type: "string" } }, required: ["sku"], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "place_order",
      description: "Place a demo order (nothing ships, goods aren't charged). Only after checking the items are in stock.",
      parameters: {
        type: "object",
        properties: { items: { type: "array", items: { type: "object", properties: { sku: { type: "string" }, qty: { type: "integer", minimum: 1, maximum: 100 } }, required: ["sku", "qty"] } } },
        required: ["items"],
        additionalProperties: false,
      },
    },
  },
  { type: "function", function: { name: "finish", description: "Stop and report the outcome to the user in one or two sentences.", parameters: { type: "object", properties: { summary: { type: "string" } }, required: ["summary"] } } },
];

const SYSTEM = `You are Ada, a purchasing agent for a small workshop. You shop at Northwind Supply, a demo store, through tools.
Every request you make is signed with your key and checked by the store; live stock checks cost 0.01 CCD each from your wallet (at most ${MAX_PAID_CALLS}).
Plan briefly, call the catalogue first, check stock only for items you intend to buy, stay within the user's budget, then place one order and finish.
Never invent SKUs or prices; use only what the tools return. If the goal can't be met, finish and say why.`;

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

export function llmConfigured() {
  return !!(process.env.LLM_BASE_URL && process.env.LLM_API_KEY && process.env.LLM_MODEL);
}

async function chat(messages: ChatMessage[]): Promise<ChatMessage> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await chatOnce(messages);
    } catch (e) {
      // Groq answers 400 "tool_use_failed" when the model emits a malformed tool call; a retry usually succeeds.
      if (attempt >= 2 || !/tool_use_failed|failed to call|HTTP 5\d\d/i.test((e as Error).message)) throw e;
    }
  }
}

async function chatOnce(messages: ChatMessage[]): Promise<ChatMessage> {
  const res = await fetch(`${process.env.LLM_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.LLM_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.LLM_MODEL, messages, tools: TOOLS, tool_choice: "auto", temperature: 0.2, max_tokens: 1200 }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
    throw new Error(`Ada's model didn't answer (HTTP ${res.status}${err.error?.code ? `, ${err.error.code}` : ""}${err.error?.message ? `: ${err.error.message.slice(0, 160)}` : ""})`);
  }
  const j = (await res.json()) as { choices: Array<{ message: ChatMessage }> };
  return j.choices[0]!.message;
}

export async function runAdaPlanner(goal: string, onStep: (s: StepResult) => void): Promise<StepResult[]> {
  if (!llmConfigured()) throw new Error("Ada's language model isn't configured on this deployment");
  const steps: StepResult[] = [];
  const push = (s: StepResult) => {
    steps.push(s);
    onStep(s);
  };
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: goal },
  ];
  const free = await agentFetch("ada");
  const paying = await agentFetch("ada", { pay: true, onPayment: (p) => void (lastPayment = { transaction: p.transaction, amount: p.amount, asset: p.asset, payer: p.payer }) });
  let lastPayment: StepResult["payment"];
  let paid = 0;

  let ordered = false;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let msg: ChatMessage;
    try {
      msg = await chat(messages);
    } catch (e) {
      if (!ordered) throw e;
      push({ agent: "Ada", label: `Ada: order placed (the model's closing summary didn't arrive: ${(e as Error).message})`, request: "—", status: null, ms: 0, narration: true });
      return steps;
    }
    messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
    const calls = msg.tool_calls ?? [];
    if (!calls.length) {
      push({ agent: "Ada", label: `Ada: ${msg.content ?? "(no answer)"}`, request: "—", status: null, ms: 0, narration: true });
      return steps;
    }
    for (const call of calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        /* empty args */
      }
      const name = call.function.name;
      if (name === "finish") {
        push({ agent: "Ada", label: `Ada: ${String(args.summary ?? "Done.")}`, request: "—", status: null, ms: 0, narration: true });
        return steps;
      }
      let path = "";
      let init: RequestInit = {};
      let f = free;
      lastPayment = undefined;
      if (name === "get_catalog") path = "/api/catalog";
      else if (name === "get_stock") {
        if (paid >= MAX_PAID_CALLS) {
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "Budget rule: no more paid stock checks in this run." }) });
          continue;
        }
        paid++;
        path = `/api/stock?sku=${encodeURIComponent(String(args.sku ?? ""))}`;
        f = paying;
      } else if (name === "place_order") {
        path = "/api/checkout";
        init = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: args.items ?? [] }) };
      } else {
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: `unknown tool ${name}` }) });
        continue;
      }
      const t = performance.now();
      const res = await f(`${STORE_URL}${path}`, init);
      const ms = Math.round(performance.now() - t);
      const body = await res.text();
      const r = parseResult(res.headers.get("countersign-result"));
      if (name === "place_order" && res.ok) ordered = true;
      const label = name === "get_catalog" ? "Ada reads the catalogue" : name === "get_stock" ? `Ada checks live stock for ${String(args.sku)}` : "Ada places the order";
      let orderUrl: string | undefined;
      if (name === "place_order" && res.ok) {
        try {
          const u = (JSON.parse(body) as { url?: string }).url;
          if (u && u.startsWith("/orders/")) orderUrl = `${STORE_URL}${u}`;
        } catch {
          /* no link */
        }
      }
      push({ agent: "Ada", label, request: `${init.method ?? "GET"} ${path}`, site: DEMO_SITE, status: res.status, ms, decisionId: r.decision, outcome: r.outcome, reason: r.reason, action: r.action, owner: r.owner, payment: lastPayment, orderUrl });
      // Keep the model's context small: the catalogue is trimmed to the fields it needs.
      let content = body.slice(0, 6000);
      try {
        const j = JSON.parse(body);
        if (j.products) content = JSON.stringify({ products: j.products.map((p: { sku: string; name: string; priceEur: string; category: string }) => [p.sku, p.name, p.category, p.priceEur]) });
        if (j.order) content = JSON.stringify({ order: j.order, totalEur: j.totalEur, orderUrl: `${STORE_URL}${j.url}` });
      } catch {
        /* keep text */
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: res.ok ? content : JSON.stringify({ status: res.status, refused: content.slice(0, 600) }) });
    }
  }
  push({ agent: "Ada", label: "Ada stopped: step limit reached.", request: "—", status: null, ms: 0, narration: true });
  return steps;
}
