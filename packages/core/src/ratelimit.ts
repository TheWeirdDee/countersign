/** Token bucket per (site, owner, rule): capacity = perMinute, refill perMinute/60 tokens per second (F8). */
export interface Bucket {
  tokens: number;
  updatedAt: number; // ms
}
export function takeToken(b: Bucket | undefined, perMinute: number, nowMs: number): { allowed: boolean; bucket: Bucket; retryAfterS: number } {
  const rate = perMinute / 60000;
  const cur = b ? Math.min(perMinute, b.tokens + (nowMs - b.updatedAt) * rate) : perMinute;
  if (cur >= 1) return { allowed: true, bucket: { tokens: cur - 1, updatedAt: nowMs }, retryAfterS: 0 };
  return { allowed: false, bucket: { tokens: cur, updatedAt: nowMs }, retryAfterS: Math.max(1, Math.ceil((1 - cur) / rate / 1000)) };
}
