import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Local development: read the repository's root .env.local (Next only reads env files in this folder).
const rootEnv = resolve(process.cwd(), "../../.env.local");
if (process.env.NODE_ENV !== "production" && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config: NextConfig = {
  transpilePackages: ["@countersign/core", "@countersign/verify", "@countersign/agent", "@countersign/db"],
  serverExternalPackages: ["@concordium/web-sdk", "@x402/concordium", "@grpc/grpc-js", "@node-rs/argon2", "ws", "undici"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "x-content-type-options", value: "nosniff" },
          { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
          { key: "x-frame-options", value: "DENY" },
          { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default config;
