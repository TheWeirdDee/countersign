import results from "@/generated/results.json";

interface Results {
  impostor?: { refused: number; attempts: number };
  valid?: { wronglyRefused: number; total: number };
  warmP50Ms?: number;
}

/** The landing proof strip, filled only from the measurement script's output (RESULTS.md). Hidden until measured. */
export function proofStrip(): string | null {
  const r = results as Results;
  if (!r.impostor || !r.valid || r.warmP50Ms == null) return null;
  return `Impostor requests refused: ${r.impostor.refused} of ${r.impostor.attempts} · Valid agents wrongly refused: ${r.valid.wronglyRefused} of ${r.valid.total} · Check time with warm cache: ${r.warmP50Ms} ms median`;
}
