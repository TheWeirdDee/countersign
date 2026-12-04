import type { NextConfig } from "next";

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
