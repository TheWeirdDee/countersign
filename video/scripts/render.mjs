// Renders out/countersign-demo.mp4 (1920x1080, H.264 + AAC) and out/countersign-demo.srt.
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { srt, TOTAL_FRAMES } from "../src/timing.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
await mkdir(new URL("../out/", import.meta.url), { recursive: true });
const serveUrl = await bundle({ entryPoint: fileURLToPath(new URL("../src/index.ts", import.meta.url)), publicDir: fileURLToPath(new URL("../public", import.meta.url)), rootDir: root });
const composition = await selectComposition({ serveUrl, id: "CountersignDemo" });
const outputLocation = fileURLToPath(new URL(`../out/${process.env.OUT_NAME ?? "countersign-demo"}.mp4`, import.meta.url));
let last = -1;
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  crf: 16,
  audioCodec: "aac",
  outputLocation,
  concurrency: Number(process.env.CONCURRENCY ?? 4),
  frameRange: process.env.FRAMES ? process.env.FRAMES.split("-").map(Number) : undefined,
  browserExecutable: process.env.E2E_CHROMIUM,
  onProgress: ({ progress }) => {
    const p = Math.floor(progress * 20);
    if (p !== last) (last = p), process.stdout.write(`${p * 5}% `);
  },
});
await writeFile(new URL("../out/countersign-demo.srt", import.meta.url), srt());
console.log(`\n${outputLocation} · ${(TOTAL_FRAMES / 30).toFixed(1)} s`);
