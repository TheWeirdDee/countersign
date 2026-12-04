import { lookup } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as ufetch } from "undici";
import { FetchBlockedError, isPrivateAddress, readCapped, type SafeFetch } from "@countersign/core";

/**
 * Node SafeFetch: https only, no redirects, size cap, timeout, and DNS-level SSRF protection. The resolved address
 * is checked inside the connector, so the IP that is validated is the IP that is connected to (no rebinding gap).
 * Caps outbound concurrency at 8 connections per origin.
 */
const agent = new Agent({
  connections: 8,
  connect: {
    lookup(hostname, options, cb) {
      lookup(hostname, { ...options, all: true }, (err, addrs) => {
        if (err) return cb(err, "", 0);
        const list = (Array.isArray(addrs) ? addrs : [addrs]) as Array<{ address: string; family: number }>;
        const bad = list.find((a) => isPrivateAddress(a.address));
        if (bad) return cb(new FetchBlockedError(`${hostname} resolves to a private address`) as NodeJS.ErrnoException, "", 0);
        const first = list[0]!;
        (options as { all?: boolean }).all ? cb(null, list as never, 0) : cb(null, first.address, first.family);
      });
    },
  },
});

export const nodeSafeFetch: SafeFetch = async (url, opts) => {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new FetchBlockedError("only https is allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || (isIP(host) && isPrivateAddress(host))) throw new FetchBlockedError("private address");
  let res;
  try {
    res = await ufetch(u, { redirect: "manual", dispatcher: agent, signal: AbortSignal.timeout(opts.timeoutMs), headers: opts.accept ? { accept: opts.accept } : {} });
  } catch (e) {
    const cause = (e as { cause?: unknown }).cause;
    if (cause instanceof FetchBlockedError) throw cause;
    throw e;
  }
  return { status: res.status, headers: res.headers as unknown as Headers, body: await readCapped(res as unknown as Response, opts.maxBytes) };
};
