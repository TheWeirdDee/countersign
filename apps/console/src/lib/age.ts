/* Pure helpers for the owner age proof (no server-only imports, so they can be unit-tested). */

/** YYYYMMDD in UTC. */
export const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

/**
 * Does every proved credential show a date of birth before the cutoff for `minAge` today? Checked by meaning, not by
 * comparing JSON text: the wallet and the SDK's wasm may order keys differently, name the attribute "dob" or by its
 * index (3), and a request made just before midnight UTC carries the previous day's bound (which is stricter, so fine).
 */
export function provesMinimumAge(statements: Array<{ statement: unknown }>, minAge: number, now = new Date()): boolean {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - minAge, now.getUTCMonth(), now.getUTCDate() + 1));
  const latest = ymd(cutoff); // upper bound is exclusive: born before this day means minAge or older today (UTC)
  if (!statements.length) return false;
  return statements.every(({ statement }) =>
    (Array.isArray(statement) ? statement : []).some((a: any) => {
      const tag = String(a?.attributeTag ?? "");
      if (a?.type !== "AttributeInRange" || (tag !== "dob" && tag !== "3")) return false;
      const upper = String(a.upper ?? "");
      return /^\d{8}$/.test(upper) && upper <= latest;
    }),
  );
}
