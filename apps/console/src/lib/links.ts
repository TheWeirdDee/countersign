/** The published demo video. Empty until it is uploaded; pages show the link only when it is set. */
export const VIDEO_URL = "https://youtu.be/4sFMc0rm7yk";

/** Every deployed URL, API, receipt and main code path. Shown on /docs#resources; the README has the same list. */
export const LINKS: Array<[string, Array<[string, string]>]> = [
  [
    "Live demo (Concordium testnet)",
    [
      [
        "Home",
        "https://countersign-live.vercel.app"
      ],
      [
        "Guide: end to end",
        "https://countersign-live.vercel.app/guide"
      ],
      [
        "Evidence: every claim with its proof",
        "https://countersign-live.vercel.app/evidence"
      ],
      [
        "Roadmap: rollout stages and exit criteria",
        "https://countersign-live.vercel.app/roadmap"
      ],
      [
        "Prove your age (any testnet account)",
        "https://countersign-live.vercel.app/prove/northwind"
      ],
      [
        "Compare: Ada vs the impostor",
        "https://countersign-live.vercel.app/compare"
      ],
      [
        "Try it: live scenarios",
        "https://countersign-live.vercel.app/try"
      ],
      [
        "Docs",
        "https://countersign-live.vercel.app/docs"
      ],
      [
        "Your agents (Browser Wallet sign-in)",
        "https://countersign-live.vercel.app/app/owner"
      ],
      [
        "Set up your agent",
        "https://countersign-live.vercel.app/app/agents"
      ],
      [
        "Age proof (owner of Ada and Bram)",
        "https://countersign-live.vercel.app/prove/northwind?owner=3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he"
      ]
    ]
  ],
  [
    "Demo console (read-only, Northwind store)",
    [
      [
        "Overview",
        "https://countersign-live.vercel.app/app/sites/northwind/overview"
      ],
      [
        "Traffic",
        "https://countersign-live.vercel.app/app/sites/northwind/traffic"
      ],
      [
        "Payments",
        "https://countersign-live.vercel.app/app/sites/northwind/payments"
      ],
      [
        "Owners",
        "https://countersign-live.vercel.app/app/sites/northwind/owners"
      ],
      [
        "Blocked owners",
        "https://countersign-live.vercel.app/app/sites/northwind/bans"
      ],
      [
        "Rules",
        "https://countersign-live.vercel.app/app/sites/northwind/rules"
      ],
      [
        "Record (hash chain and anchors)",
        "https://countersign-live.vercel.app/app/sites/northwind/record"
      ],
      [
        "Settings",
        "https://countersign-live.vercel.app/app/sites/northwind/settings"
      ],
      [
        "Ada's quote service console",
        "https://countersign-live.vercel.app/app/sites/ada-quotes/traffic"
      ]
    ]
  ],
  [
    "Demo store and agents",
    [
      [
        "Northwind store",
        "https://northwind-countersign.vercel.app"
      ],
      [
        "Store: agent API",
        "https://northwind-countersign.vercel.app/agents"
      ],
      [
        "Store health",
        "https://northwind-countersign.vercel.app/health"
      ],
      [
        "Ada: key directory",
        "https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory"
      ],
      [
        "Ada: Agent Card",
        "https://ada-countersign.vercel.app/.well-known/agent-card.json"
      ],
      [
        "Bram: Agent Card",
        "https://bram-countersign.vercel.app/.well-known/agent-card.json"
      ],
      [
        "Cleo: Agent Card",
        "https://cleo-countersign.vercel.app/.well-known/agent-card.json"
      ],
      [
        "x402 facilitator",
        "https://pay-countersign.vercel.app"
      ],
      [
        "Facilitator: supported schemes",
        "https://pay-countersign.vercel.app/supported"
      ]
    ]
  ],
  [
    "APIs",
    [
      [
        "Console health",
        "https://countersign-live.vercel.app/api/health"
      ],
      [
        "POST /api/v1/verify (remote mode, site API key)",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/app/api/v1/verify/route.ts"
      ],
      [
        "POST /api/v1/agent-check (check an agent's directory)",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/app/api/v1/agent-check/route.ts"
      ],
      [
        "/api/v1/proofs/challenge and /verify (owner age proof)",
        "https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/api/v1/proofs"
      ],
      [
        "/api/v1/sites/{site}/decisions, incidents, anchor",
        "https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/api/v1/sites/%5Bsite%5D"
      ]
    ]
  ],
  [
    "On Concordium (CCDExplorer, testnet)",
    [
      [
        "Ada's key binding (CIS-8)",
        "https://ccdexplorer.io/testnet/transaction/dfbe7d914327027449ca5c5cbeede02c7aad4bb1f19c2d482c1ef0f03308774a"
      ],
      [
        "Ada's registration (CIS-8004)",
        "https://ccdexplorer.io/testnet/transaction/1e86a04998f7bbc4cd0948cf23029588c2da69762967c43e1eb4df24dee9e3f2"
      ],
      [
        "Ada pays for live stock (0.01 CCD)",
        "https://ccdexplorer.io/testnet/transaction/b5f955552dee9ceb9bb50297303aa0ccd9185e6fa62aa6cf0de2be1dd785e869"
      ],
      [
        "Cleo pays Ada for a quote (0.02 CCD)",
        "https://ccdexplorer.io/testnet/transaction/752f88f03782035abce347120a653bef2b3d63c547c03734b428e11f977cc269"
      ],
      [
        "Payment made from MCP Inspector",
        "https://ccdexplorer.io/testnet/transaction/0cd2498029f3e1040997a750c7121628e08ccf1fcec48b69bf99fc02d275fe68"
      ],
      [
        "Decision-record anchor, records 1–106",
        "https://ccdexplorer.io/testnet/transaction/d8607d8f0e860114df020f7ca0a7c8e184ca1f46436948f7cef5600a8baa1f84"
      ],
      [
        "Ada's card hash re-pinned (skills added)",
        "https://ccdexplorer.io/testnet/transaction/c6d7a46693bf6cad022572e9f6123832c7703307c575a75cf44484438b0f74f4"
      ],
      [
        "Owner A account",
        "https://ccdexplorer.io/testnet/account/3i86D8Zw8G2NXeMPgXKen7LTf71g16TK1mW8zkVkpkd2j1s6he"
      ]
    ]
  ],
  [
    "Code",
    [
      [
        "Verification pipeline",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/pipeline.ts"
      ],
      [
        "Reason codes",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/reasons.ts"
      ],
      [
        "Registry readers: MCP",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/core/src/registry/mcp.ts"
      ],
      [
        "Registry readers: gRPC fallback",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/verify/src/grpc-registry.ts"
      ],
      [
        "Middleware (Hono, Express, Next.js, remote)",
        "https://github.com/TheWeirdDee/countersign/tree/main/packages/verify/src"
      ],
      [
        "SSRF-safe fetcher",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/verify/src/node-fetch.ts"
      ],
      [
        "Agent SDK and CLI",
        "https://github.com/TheWeirdDee/countersign/tree/main/packages/agent/src"
      ],
      [
        "MCP server",
        "https://github.com/TheWeirdDee/countersign/blob/main/packages/mcp/src/server.ts"
      ],
      [
        "Owner area (wallet sign-in, wizard)",
        "https://github.com/TheWeirdDee/countersign/tree/main/apps/console/src/app/app/owner"
      ],
      [
        "Owner age proof",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/console/src/lib/proofs.ts"
      ],
      [
        "pnpm site (sites and API keys)",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/console/scripts/site.ts"
      ],
      [
        "Demo store",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/store/src/app.tsx"
      ],
      [
        "x402 facilitator",
        "https://github.com/TheWeirdDee/countersign/blob/main/apps/facilitator/src/app.ts"
      ],
      [
        "Database migrations",
        "https://github.com/TheWeirdDee/countersign/tree/main/packages/db/migrations"
      ]
    ]
  ],
  [
    "Examples, docs and evidence",
    [
      [
        "Protect one endpoint (Hono)",
        "https://github.com/TheWeirdDee/countersign/tree/main/examples/protect-hono"
      ],
      [
        "Example agents",
        "https://github.com/TheWeirdDee/countersign/tree/main/examples/agents"
      ],
      [
        "Cloudflare Worker",
        "https://github.com/TheWeirdDee/countersign/tree/main/examples/worker"
      ],
      [
        "Site quickstart",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/quickstart-site.md"
      ],
      [
        "Agent quickstart",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/quickstart-agent.md"
      ],
      [
        "Architecture",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/architecture.md"
      ],
      [
        "Reason codes reference",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/reference/reason-codes.md"
      ],
      [
        "MCP reference and Inspector run",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/reference/mcp.md"
      ],
      [
        "Decision records (ADRs)",
        "https://github.com/TheWeirdDee/countersign/tree/main/docs/decisions"
      ],
      [
        "Path to mainnet",
        "https://github.com/TheWeirdDee/countersign/blob/main/docs/path-to-mainnet.md"
      ],
      [
        "Measured results",
        "https://github.com/TheWeirdDee/countersign/blob/main/RESULTS.md"
      ],
      [
        "Security policy",
        "https://github.com/TheWeirdDee/countersign/blob/main/SECURITY.md"
      ]
    ]
  ],
  [
    "Build and quality",
    [
      [
        "CI and deploy",
        "https://github.com/TheWeirdDee/countersign/actions/workflows/ci.yml"
      ],
      [
        "Live end-to-end and accessibility tests",
        "https://github.com/TheWeirdDee/countersign/actions/workflows/e2e.yml"
      ],
      [
        "CodeQL",
        "https://github.com/TheWeirdDee/countersign/actions/workflows/codeql.yml"
      ],
      [
        "OpenSSF Scorecard",
        "https://scorecard.dev/viewer/?uri=github.com/TheWeirdDee/countersign"
      ],
      [
        "Browser tests",
        "https://github.com/TheWeirdDee/countersign/tree/main/e2e"
      ]
    ]
  ]
];
