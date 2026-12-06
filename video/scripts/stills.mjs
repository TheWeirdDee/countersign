// Renders sample frames (PNG) to check framing without a full render: node --import tsx scripts/stills.mjs 3 10 25.5 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../out/stills/", import.meta.url));
await mkdir(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: fileURLToPath(new URL("../src/index.ts", import.meta.url)), publicDir: fileURLToPath(new URL("../public", import.meta.url)) });
const composition = await selectComposition({ serveUrl, id: "CountersignDemo", browserExecutable: process.env.E2E_CHROMIUM });
console.log(`duration ${(composition.durationInFrames / 30).toFixed(1)} s`);
for (const s of process.argv.slice(2)) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round(Number(s) * 30));
  await renderStill({ composition, serveUrl, frame, output: `${out}t${String(s).padStart(5, "0")}.png`, browserExecutable: process.env.E2E_CHROMIUM, scale: 0.5 });
}
console.log("ok");
