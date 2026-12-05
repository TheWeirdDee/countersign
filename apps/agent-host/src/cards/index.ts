// Exact Agent Card bytes written by `countersign setup`; their SHA-256 is pinned on Concordium.
import ada from "./ada";
import bram from "./bram";
import cleo from "./cleo";

export const CARDS: Record<string, string> = { ada, bram, cleo };
