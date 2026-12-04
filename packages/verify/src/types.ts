import type { EnforceResult } from "./enforce";
/** Anything that can decide on a request: local mode (createCountersign) or remote mode (remoteCountersign). */
export interface Enforcer {
  enforce(request: Request, body?: Uint8Array, clientIp?: string): Promise<EnforceResult>;
}
