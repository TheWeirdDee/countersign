// Generates the narration with Cartesia: one WAV per scene, from the exact narration text in src/timeline.ts.
// Needs CARTESIA_API_KEY in the repository's .env.local. Optional: CARTESIA_VOICE_ID (otherwise a narrator
// voice is picked from Cartesia's library and named in the output), CARTESIA_MODEL, CARTESIA_SPEED.
//   pnpm voice            # all scenes      ·   pnpm voice s03-compare   # one scene
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { SCENES } from "../src/timeline.ts";

const KEY = process.env.CARTESIA_API_KEY;
if (!KEY) {
  console.error("CARTESIA_API_KEY isn't set. Add it to the repository's .env.local (never commit it), then run this again.");
  process.exit(1);
}
const API = "https://api.cartesia.ai";
const H = { Authorization: `Bearer ${KEY}`, "X-API-Key": KEY, "Cartesia-Version": process.env.CARTESIA_VERSION ?? "2026-08-14", "Content-Type": "application/json" };

async function pickVoice() {
  if (process.env.CARTESIA_VOICE_ID) return { id: process.env.CARTESIA_VOICE_ID, name: "(from CARTESIA_VOICE_ID)" };
  for (const q of ["narrator", "documentary", "calm"]) {
    const r = await fetch(`${API}/voices?limit=20&language=en&q=${q}`, { headers: H });
    if (!r.ok) throw new Error(`voices: ${r.status} ${await r.text()}`);
    const j = await r.json();
    const v = (j.data ?? j)[0];
    if (v) return v;
  }
  throw new Error("No voice found; set CARTESIA_VOICE_ID.");
}

const out = new URL("../public/voice/", import.meta.url);
await mkdir(out, { recursive: true });
const durFile = new URL("../src/voice.json", import.meta.url);
const durations = JSON.parse(await readFile(durFile, "utf8").catch(() => "{}"));
const only = process.argv[2];
const voice = await pickVoice();
console.log(`Voice: ${voice.name} (${voice.id})`);

for (const s of SCENES) {
  if (only && s.id !== only) continue;
  const body = {
    model_id: process.env.CARTESIA_MODEL ?? "sonic-3.6",
    transcript: s.narration,
    voice: { mode: "id", id: voice.id },
    output_format: { container: "wav", encoding: "pcm_s16le", sample_rate: 44100 },
    language: "en",
    generation_config: { speed: Number(process.env.CARTESIA_SPEED ?? 1) },
  };
  const r = await fetch(`${API}/tts/bytes`, { method: "POST", headers: H, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${s.id}: ${r.status} ${await r.text()}`);
  const buf = Buffer.from(await r.arrayBuffer());
  // WAV: find the "data" chunk and read its size; 16-bit mono at 44.1 kHz unless the header says otherwise.
  const channels = buf.readUInt16LE(22);
  const rate = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  let i = 12;
  let dataBytes = buf.length - 44;
  while (i < buf.length - 8) {
    const id = buf.toString("ascii", i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    if (id === "data") {
      dataBytes = size === 0xffffffff || size === 0 ? buf.length - i - 8 : size;
      break;
    }
    i += 8 + size;
  }
  const seconds = dataBytes / (rate * channels * (bits / 8));
  // Pauses (>= 180 ms under -45 dBFS): caption changes snap to them so captions switch when the voice does.
  const start = i + 8;
  const win = Math.round(rate * 0.02);
  const pauses = [];
  let run = 0;
  for (let f = 0; f + win <= dataBytes / (channels * 2); f += win) {
    let sum = 0;
    for (let k = 0; k < win; k++) {
      const v = buf.readInt16LE(start + (f + k) * channels * 2) / 32768;
      sum += v * v;
    }
    if (Math.sqrt(sum / win) < 0.0056) run++;
    else {
      if (run >= 9) pauses.push(Math.round(((f - (run * win) / 2) / rate) * 1000) / 1000);
      run = 0;
    }
  }
  await writeFile(new URL(`${s.id}.wav`, out), buf);
  durations[s.id] = { file: `voice/${s.id}.wav`, seconds: Math.round(seconds * 1000) / 1000, pauses };
  console.log(`${s.id}: ${seconds.toFixed(2)} s`);
}
await writeFile(durFile, JSON.stringify(durations, null, 2) + "\n");
const total = Object.values(durations).reduce((a, d) => a + d.seconds, 0);
console.log(`Voice total ${total.toFixed(1)} s (video adds about ${(SCENES.length * 0.9).toFixed(0)} s of air).`);
