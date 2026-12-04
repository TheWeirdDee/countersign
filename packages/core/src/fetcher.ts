/** A fetch that enforces Countersign's outbound safeguards. Runtime-specific implementations live in @countersign/verify. */
export interface SafeFetchResult {
  status: number;
  headers: Headers;
  body: Uint8Array;
}
export interface SafeFetchOptions {
  maxBytes: number;
  timeoutMs: number;
  accept?: string;
}
export type SafeFetch = (url: string, opts: SafeFetchOptions) => Promise<SafeFetchResult>;

export class FetchBlockedError extends Error {}

/** IPv4/IPv6 literals in private, loopback, link-local, unique-local, CGNAT, multicast or unspecified ranges. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  const l = ip.toLowerCase();
  return l === "::" || l === "::1" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe8") ||
    l.startsWith("fe9") || l.startsWith("fea") || l.startsWith("feb") || l.startsWith("ff") || l.startsWith("64:ff9b");
}

/** Read a body stream with a hard byte cap. */
export async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array> {
  const len = Number(res.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new FetchBlockedError(`response larger than ${maxBytes} bytes`);
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new FetchBlockedError(`response larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/**
 * Portable safe fetch (Workers, browsers): https only, no redirects, size cap, timeout, and no IP-literal hosts in
 * private ranges. DNS-level checks need a runtime resolver; Node gets one in @countersign/verify.
 */
export const basicSafeFetch: SafeFetch = async (url, opts) => {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new FetchBlockedError("only https is allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || isPrivateAddress(host)) throw new FetchBlockedError("private address");
  const res = await fetch(u, {
    redirect: "manual",
    signal: AbortSignal.timeout(opts.timeoutMs),
    headers: opts.accept ? { accept: opts.accept } : {},
  });
  return { status: res.status, headers: res.headers, body: await readCapped(res, opts.maxBytes) };
};
