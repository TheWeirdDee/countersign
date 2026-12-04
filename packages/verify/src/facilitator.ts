import type { PaymentPayload, PaymentRequirements, SettleResponse, SupportedResponse, VerifyResponse } from "@x402/core/types";

/** HTTP client for an x402 facilitator (`/supported`, `/verify`, `/settle`). */
export class FacilitatorClient {
  private supported: { at: number; value: SupportedResponse } | undefined;
  constructor(private readonly baseUrl: string, private readonly apiKey = process.env.FACILITATOR_API_KEY) {}

  private headers() {
    return { "content-type": "application/json", ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) };
  }

  async getSupported(): Promise<SupportedResponse> {
    if (this.supported && Date.now() - this.supported.at < 300_000) return this.supported.value;
    const r = await fetch(new URL("/supported", this.baseUrl), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`facilitator /supported HTTP ${r.status}`);
    const value = (await r.json()) as SupportedResponse;
    this.supported = { at: Date.now(), value };
    return value;
  }

  async feePayer(network: string): Promise<string> {
    const s = await this.getSupported();
    const kind = s.kinds.find((k) => k.scheme === "exact" && k.network === network);
    const fp = kind?.extra?.feePayer;
    if (typeof fp !== "string") throw new Error(`facilitator doesn't sponsor exact/${network}`);
    return fp;
  }

  async verify(paymentPayload: PaymentPayload, paymentRequirements: PaymentRequirements): Promise<VerifyResponse> {
    const r = await fetch(new URL("/verify", this.baseUrl), { method: "POST", headers: this.headers(), body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements }), signal: AbortSignal.timeout(20_000) });
    if (r.status >= 500) throw new Error(`facilitator /verify HTTP ${r.status}`);
    return (await r.json()) as VerifyResponse;
  }

  async settle(paymentPayload: PaymentPayload, paymentRequirements: PaymentRequirements): Promise<SettleResponse> {
    const r = await fetch(new URL("/settle", this.baseUrl), { method: "POST", headers: this.headers(), body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements }), signal: AbortSignal.timeout(90_000) });
    if (r.status >= 500 && r.status !== 502) throw new Error(`facilitator /settle HTTP ${r.status}`);
    return (await r.json()) as SettleResponse;
  }
}
