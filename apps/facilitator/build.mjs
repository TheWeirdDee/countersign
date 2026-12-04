// Bundle the Hono app (with workspace packages) into one ESM file the Vercel function imports.
import { build } from "esbuild";
await build({
  entryPoints: ["src/app.ts"],
  outfile: "dist/app.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
