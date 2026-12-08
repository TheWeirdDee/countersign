import { describe, expect, it } from "vitest";
import { assessRun, retryOnceIfUnavailable, type StepResult } from "../src/lib/demo/types";

const step = (status: number | null, extra: Partial<StepResult> = {}): StepResult => ({ agent: "a", label: "l", request: "GET /", status, ms: 1, ...extra });
const down = () => step(503, { reason: "registry_unavailable" });

describe("bounded retry for read-only demo requests", () => {
  it("a first 503 followed by success: one retry, the success is what is shown", async () => {
    let calls = 0;
    const r = await retryOnceIfUnavailable(async () => (++calls === 1 ? down() : step(200, { reason: "ok" })), 0);
    expect(calls).toBe(2);
    expect(r.status).toBe(200);
    expect(r.retried).toBe(true);
  });
  it("a sustained outage: exactly one retry, then the outage is returned as is", async () => {
    let calls = 0;
    const r = await retryOnceIfUnavailable(async () => (calls++, down()), 0);
    expect(calls).toBe(2);
    expect(r.reason).toBe("registry_unavailable");
  });
  it("a verdict is never retried", async () => {
    let calls = 0;
    const r = await retryOnceIfUnavailable(async () => (calls++, step(403, { reason: "bad_signature" })), 0);
    expect(calls).toBe(1);
    expect(r.retried).toBeUndefined();
  });
});

describe("how a run ended", () => {
  it("compare: Ada 200 and the impostor 403 is as expected", () => {
    expect(assessRun("compare", [step(200), step(403)]).outcome).toBe("as_expected");
  });
  it("compare during an outage is 'unavailable', never done", () => {
    const a = assessRun("compare", [down(), step(403)]);
    expect(a.outcome).toBe("unavailable");
    expect(a.note).toMatch(/temporarily unavailable for 1 of 2/);
  });
  it("pay needs both 200s with settled transactions", () => {
    const paid = (s: number) => step(s, { payment: { transaction: "tx" } });
    expect(assessRun("pay", [paid(200), paid(200)]).outcome).toBe("as_expected");
    expect(assessRun("pay", [paid(200), step(402)]).outcome).toBe("unexpected");
    expect(assessRun("pay", [paid(200), step(200)]).outcome).toBe("unexpected"); // 200 without a settlement
  });
  it("ban: five 200s, 429, two 403s, then 200", () => {
    const ok = [200, 200, 200, 200, 200, 429, 403, 403, 200].map((s) => step(s));
    expect(assessRun("ban", ok).outcome).toBe("as_expected");
    expect(assessRun("ban", ok.slice(0, 8)).outcome).toBe("unexpected");
  });
  it("plan: any server error makes it unexpected", () => {
    expect(assessRun("plan", [step(200), step(201)]).outcome).toBe("as_expected");
    expect(assessRun("plan", [step(200), step(500)]).outcome).toBe("unexpected");
  });
});
