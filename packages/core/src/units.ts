/** Display ↔ atomic amounts (CCD: microCCD, 6 decimals; PLTs: their own decimals). */
export function toAtomicUnits(display: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(display)) throw new Error(`bad amount ${display}`);
  const [i, f = ""] = display.split(".");
  if (f.length > decimals) throw new Error(`too many decimals in ${display}`);
  return BigInt(i!) * 10n ** BigInt(decimals) + BigInt(f.padEnd(decimals, "0") || "0");
}
export function fromAtomicUnits(atomic: string | bigint, decimals: number): string {
  const v = BigInt(atomic);
  const base = 10n ** BigInt(decimals);
  const f = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${v / base}${f ? "." + f : ""}`;
}
