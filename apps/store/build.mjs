// Bundle the Hono app (with workspace packages) into one ESM file the Vercel function imports.
import { build } from "esbuild";
await build({
  entryPoints: ["src/app.tsx"],
  outfile: "dist/app.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  // The Concordium SDK loads its WebAssembly from beside its own files, so it cannot be bundled; it is
  // installed as a dependency of this app and loaded from node_modules at runtime.
  external: ["@concordium/web-sdk", "@concordium/web-sdk/*"],
  logLevel: "info",
});
