import { bytesToHex, hexToBytes, sha256 } from "./b64";
import { canonicalize } from "./jcs";

export const GENESIS_HASH = "0".repeat(64);

/** record_hash = SHA-256(JCS(decision without recordHash) || prev_hash bytes) (PRD F11 AC1). */
export async function recordHash(entry: Record<string, unknown>, prevHashHex: string): Promise<string> {
  const { recordHash: _omit, ...rest } = entry;
  const body = new TextEncoder().encode(canonicalize(rest));
  const prev = hexToBytes(prevHashHex);
  const buf = new Uint8Array(body.length + prev.length);
  buf.set(body);
  buf.set(prev, body.length);
  return bytesToHex(await sha256(buf));
}

export interface ChainRow {
  id: string;
  seq: number;
  prevHash: string;
  recordHash: string;
  entry: Record<string, unknown>;
}
export interface ChainReport {
  ok: boolean;
  checked: number;
  brokenAt?: { id: string; seq: number; why: string };
  head: string;
}
/** Recompute every link in order; report the first broken one (F11 AC2). */
export async function verifyChain(rows: ChainRow[], startPrev = GENESIS_HASH): Promise<ChainReport> {
  let prev = startPrev;
  let checked = 0;
  for (const r of rows) {
    const expectedSeq = checked === 0 ? rows[0]!.seq : rows[checked - 1]!.seq + 1;
    if (!Number.isSafeInteger(r.seq) || r.seq < 1 || r.seq !== expectedSeq || r.entry.seq !== r.seq || r.entry.prevHash !== r.prevHash)
      return { ok: false, checked, brokenAt: { id: r.id, seq: r.seq, why: "sequence or stored link disagrees with the record" }, head: prev };
    if (r.prevHash !== prev) return { ok: false, checked, brokenAt: { id: r.id, seq: r.seq, why: "prev_hash doesn't match the previous record" }, head: prev };
    const h = await recordHash(r.entry, prev);
    if (h !== r.recordHash) return { ok: false, checked, brokenAt: { id: r.id, seq: r.seq, why: "record_hash doesn't match its contents" }, head: prev };
    prev = h;
    checked++;
  }
  return { ok: true, checked, head: prev };
}

/** RegisterData anchor payload (F11 AC3). Kept ≤ 256 bytes. */
export function anchorPayload(siteId: string, toSeq: number, headHex: string): string {
  const s = `countersign:v1:${siteId}:${toSeq}:${headHex}`;
  if (new TextEncoder().encode(s).length > 256) throw new Error("anchor payload exceeds 256 bytes");
  return s;
}

/** Compare a finalized external checkpoint to a retained record or its boundary link. */
export function verifyCheckpoint(rows: ChainRow[], seq: number, head: string): "matched" | "mismatch" | "unavailable" {
  const row = rows.find((r) => r.seq === seq);
  if (row) return row.recordHash === head ? "matched" : "mismatch";
  if (rows[0]?.seq === seq + 1) return rows[0].prevHash === head ? "matched" : "mismatch";
  if (!rows.length || seq > rows[rows.length - 1]!.seq) return "mismatch";
  return "unavailable";
}
