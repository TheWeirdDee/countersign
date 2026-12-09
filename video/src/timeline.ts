/**
 * The demo video, scene by scene. Narration text is exactly what the voice says and what the captions show
 * (see SCRIPT.md). Camera targets and effects name rects measured on the real screens by scripts/capture.mjs.
 * Times inside a scene are fractions of that scene's length, so the picture follows the voice's real timing.
 */
export type Rect = { x: number; y: number; w: number; h: number };
export type Focus = string | Rect | { top: number }; // rect name, explicit doc rect, or "page top at y"

export interface Cam {
  at: number; // 0..1 of the segment
  focus: Focus;
  pad?: number; // CSS px of breathing room around the focus
  maxZoom?: number;
}
export type Fx =
  | { kind: "underline"; target: string | Rect; at: number; color?: string }
  | { kind: "spotlight"; target: string | Rect; from: number; to: number }
  | { kind: "cursor"; from: Focus; to: string | Rect; at: number; click?: boolean }
  | { kind: "ring"; target: string | Rect; at: number; color?: string };

export interface ShotSegment {
  type: "shot";
  shot: string; // key in public/shots/shots.json
  from: number; // 0..1 of the scene
  to: number;
  cams: Cam[];
  fx?: Fx[];
  label?: string;
}
export type Segment =
  | ShotSegment
  | { type: "kinetic"; from: number; to: number; lines: Array<{ text: string; at: number; tone?: "dim" | "accent" | "bright" }> }
  | { type: "terminal"; from: number; to: number; title: string; lines: Array<{ text: string; tone?: "ok" | "bad" | "dim" }>; note: string }
  | { type: "hood"; from: number; to: number }
  | { type: "end"; from: number; to: number };

export interface Scene {
  id: string;
  narration: string;
  segments: Segment[];
}

const LIVE = "Live · Concordium testnet · countersign-live.vercel.app";

export const SCENES: Scene[] = [
  {
    id: "s01-what",
    narration:
      "Countersign lets any website or API decide which AI agents to let in, charge, or block, by the verified person who answers for each one. It runs on Concordium.",
    segments: [
      {
        type: "kinetic",
        from: 0,
        to: 0.62,
        lines: [
          { text: "AI agents are calling your API.", at: 0.0 },
          { text: "Some are your customers'.", at: 0.22 },
          { text: "Some are scrapers.", at: 0.42, tone: "accent" },
        ],
      },
      { type: "shot", shot: "landing", from: 0.62, to: 1, label: LIVE, cams: [{ at: 0, focus: { top: 0 } }, { at: 1, focus: "hero", pad: 260 }] },
    ],
  },
  {
    id: "s02-problem",
    narration: "Sites block agents because they can't tell a customer's agent from a scraper. Registries help, but a badge is public. Anyone can copy it into their own requests.",
    segments: [
      {
        type: "shot",
        shot: "landing",
        from: 0,
        to: 1,
        label: LIVE,
        cams: [
          { at: 0, focus: "problemTitle", pad: 220 },
          { at: 0.45, focus: "problemTitle", pad: 160 },
          { at: 0.7, focus: "badgeCard", pad: 120 },
          { at: 1, focus: "csCard", pad: 120 },
        ],
        fx: [
          { kind: "underline", target: "problemTitle", at: 0.12 },
          { kind: "spotlight", target: "badgeCard", from: 0.6, to: 0.84 },
          { kind: "spotlight", target: "csCard", from: 0.86, to: 1 },
        ],
      },
    ],
  },
  {
    id: "s03-compare",
    narration:
      "This is the live demo, on Concordium testnet. Ada is a registered shopping agent. The impostor copies her valid badge, her key directory and key ID, but signs with its own key. A badge lookup lets both in. Countersign checks the signature against the key bound to Ada's owner on chain. Ada gets two hundred. The copy gets four oh three.",
    segments: [
      {
        type: "shot",
        shot: "compare-before",
        from: 0,
        to: 0.3,
        label: LIVE,
        cams: [{ at: 0, focus: { top: 0 } }, { at: 1, focus: "run", pad: 380 }],
        fx: [{ kind: "cursor", from: { x: 1500, y: 800, w: 1, h: 1 }, to: "run", at: 0.6, click: true }],
      },
      {
        type: "shot",
        shot: "compare-after",
        from: 0.3,
        to: 1,
        label: LIVE,
        cams: [
          { at: 0, focus: "table", pad: 80 },
          { at: 0.3, focus: "badgeCol", pad: 220 },
          { at: 0.5, focus: "table", pad: 60 },
          { at: 0.78, focus: "ok200", pad: 160 },
          { at: 1, focus: "no403", pad: 160 },
        ],
        fx: [
          { kind: "spotlight", target: "badgeCol", from: 0.22, to: 0.42 },
          { kind: "underline", target: "ok200", at: 0.76, color: "#79d8a0" },
          { kind: "underline", target: "no403", at: 0.92, color: "#ff9a90" },
        ],
      },
    ],
  },
  {
    id: "s04-decision",
    narration: "Every request becomes a decision you can open: what happened, why, and each check, with its source on Concordium: the key binding, the Agent Registry, the Agent Card hash.",
    segments: [
      {
        type: "shot",
        shot: "decision",
        from: 0,
        to: 1,
        label: LIVE,
        cams: [
          { at: 0, focus: "title", pad: 240 },
          { at: 0.3, focus: "summary", pad: 80 },
          { at: 0.6, focus: "checksList", pad: 60 },
          { at: 1, focus: "checksList", pad: 20 },
        ],
        fx: [
          { kind: "spotlight", target: "summary", from: 0.18, to: 0.45 },
          { kind: "spotlight", target: "checksList", from: 0.55, to: 1 },
        ],
      },
    ],
  },
  {
    id: "s05-pay",
    narration:
      "Rules act on the owner. This store charges for live stock. Ada gets a four oh two with a price, pays one cent of test CCD from her registered agent wallet, a sponsor covers the network fee, and the retry gets two hundred. The payment is a real transaction on Concordium.",
    segments: [
      {
        type: "shot",
        shot: "try-before",
        from: 0,
        to: 0.2,
        label: LIVE,
        cams: [{ at: 0, focus: "payBtn", pad: 420 }, { at: 1, focus: "payBtn", pad: 300 }],
        fx: [{ kind: "cursor", from: { x: 700, y: 900, w: 1, h: 1 }, to: "payBtn", at: 0.55, click: true }],
      },
      {
        type: "shot",
        shot: "try-pay",
        from: 0.2,
        to: 0.8,
        label: LIVE,
        cams: [
          { at: 0, focus: "row1", pad: 160 },
          { at: 0.3, focus: "s402", pad: 140 },
          { at: 0.6, focus: "sPaid", pad: 140 },
          { at: 0.85, focus: "s200", pad: 140 },
          { at: 1, focus: "row1", pad: 120 },
        ],
        fx: [
          { kind: "underline", target: "s402", at: 0.2, color: "#f0c674" },
          { kind: "underline", target: "sPaid", at: 0.5 },
          { kind: "underline", target: "s200", at: 0.78, color: "#79d8a0" },
        ],
      },
      {
        type: "shot",
        shot: "explorer",
        from: 0.8,
        to: 1,
        label: "CCDExplorer · Concordium testnet",
        // Positions on ccdexplorer.io's transaction page at 1920 px wide, read from the capture.
        cams: [{ at: 0, focus: { x: 300, y: 170, w: 1330, h: 470 } }, { at: 1, focus: { x: 300, y: 170, w: 1330, h: 470 }, pad: 30 }],
        fx: [
          { kind: "underline", target: { x: 325, y: 180, w: 275, h: 26 }, at: 0.15, color: "#79d8a0" },
          { kind: "underline", target: { x: 985, y: 302, w: 300, h: 26 }, at: 0.4 },
          { kind: "underline", target: { x: 325, y: 537, w: 610, h: 26 }, at: 0.65 },
        ],
      },
    ],
  },
  {
    id: "s06-ban",
    narration: "Block one owner, and every agent they own stops. Bram and Ada share an owner, so both are refused. Cleo has a different owner, and carries on.",
    segments: [
      {
        type: "shot",
        shot: "try-ban",
        from: 0,
        to: 1,
        label: LIVE,
        cams: [
          { at: 0, focus: "list", pad: 60 },
          { at: 0.35, focus: "bramBlocked", pad: 200 },
          { at: 0.6, focus: "adaBlocked", pad: 200 },
          { at: 1, focus: "cleo", pad: 200 },
        ],
        fx: [
          { kind: "spotlight", target: "bramBlocked", from: 0.3, to: 0.5 },
          { kind: "spotlight", target: "adaBlocked", from: 0.52, to: 0.75 },
          { kind: "spotlight", target: "cleo", from: 0.78, to: 1 },
        ],
      },
    ],
  },
  {
    id: "s06b-age",
    narration:
      "A site can also require an attribute. Ada asks for an eighteen-plus product and is refused, with a link for her owner. The owner proves it once from the Browser Wallet, with a zero-knowledge proof. Ada asks again, and she's in. The site learns yes or no, nothing else.",
    segments: [
      {
        type: "shot",
        shot: "try-age-refused",
        from: 0,
        to: 0.42,
        label: LIVE,
        cams: [{ at: 0, focus: "btn", pad: 200 }, { at: 0.45, focus: "row", pad: 160 }, { at: 1, focus: "proofLink", pad: 260 }],
        fx: [
          { kind: "cursor", from: { x: 1400, y: 800, w: 1, h: 1 }, to: "btn", at: 0.3, click: true },
          { kind: "spotlight", target: "row", from: 0.4, to: 0.7 },
          { kind: "underline", target: "proofLink", at: 0.75 },
        ],
      },
      {
        type: "shot",
        shot: "prove",
        from: 0.42,
        to: 0.7,
        label: LIVE,
        cams: [{ at: 0, focus: "title", pad: 260 }, { at: 1, focus: "button", pad: 240 }],
        fx: [{ kind: "ring", target: "button", at: 0.55 }],
      },
      {
        type: "shot",
        shot: "try-age-allowed",
        from: 0.7,
        to: 0.82,
        label: LIVE,
        cams: [{ at: 0, focus: "btn", pad: 200 }, { at: 1, focus: "row", pad: 160 }],
        fx: [{ kind: "spotlight", target: "row", from: 0.4, to: 1 }],
      },
      {
        type: "shot",
        shot: "evidence-age",
        from: 0.82,
        to: 1,
        label: LIVE,
        cams: [{ at: 0, focus: "section", pad: 80 }, { at: 1, focus: "proof", pad: 220 }],
        fx: [
          { kind: "spotlight", target: "refused", from: 0.05, to: 0.35 },
          { kind: "spotlight", target: "proof", from: 0.35, to: 0.65 },
          { kind: "spotlight", target: "allowed", from: 0.65, to: 1 },
        ],
      },
    ],
  },
  {
    id: "s07-owners",
    narration: "Owners sign in with the Concordium Browser Wallet and register their agents step by step.",
    segments: [
      {
        type: "shot",
        shot: "owner",
        from: 0,
        to: 1,
        label: "Same build, recorded locally · signed in with a testnet account",
        cams: [{ at: 0, focus: "agentCard", pad: 200 }, { at: 0.55, focus: "addAgent", pad: 260 }, { at: 1, focus: "step1", pad: 380 }],
        fx: [{ kind: "spotlight", target: "agentCard", from: 0.05, to: 0.4 }],
      },
    ],
  },
  {
    id: "s08-operators",
    narration: "For an API, it's one middleware line. Create a site with one command, protect a route, and every decision is hash-chained, with the chain anchored on Concordium.",
    segments: [
      {
        type: "shot",
        shot: "docs",
        from: 0,
        to: 0.36,
        label: LIVE,
        cams: [{ at: 0, focus: "protect", pad: 120 }, { at: 1, focus: "mount", pad: 140 }],
        fx: [{ kind: "ring", target: "mount", at: 0.45 }],
      },
      {
        type: "terminal",
        from: 0.36,
        to: 0.7,
        title: "examples/protect-hono · pnpm check",
        lines: [
          { text: "$ pnpm site create my-api --name \"My API\" --host localhost", tone: "dim" },
          { text: "$ pnpm check", tone: "dim" },
          { text: "1. Unsigned request                          → 403  unsigned", tone: "bad" },
          { text: "2. Copied identity (Ada's key, wrong signer) → 403  bad_signature", tone: "bad" },
          { text: "3. Your registered agent                     → 200  owner 3i86D8Zw…s6he", tone: "ok" },
        ],
        note: "Real output, 5 December 2026 (examples/protect-hono/README.md)",
      },
      { type: "shot", shot: "record", from: 0.7, to: 1, label: LIVE, cams: [{ at: 0, focus: "title", pad: 240 }, { at: 1, focus: "anchored", pad: 160 }], fx: [{ kind: "spotlight", target: "anchored", from: 0.35, to: 1 }] },
    ],
  },
  {
    id: "s09-hood",
    narration: "Web Bot Auth signatures, Concordium identity, the Agent Registry, and sponsored x402 payments. Measured on testnet: thirty of thirty impostors refused, no valid agent refused, eleven milliseconds per check.",
    segments: [{ type: "hood", from: 0, to: 1 }],
  },
  {
    id: "s10-close",
    narration: "Countersign. Let verified agents in, and know who answers for them.",
    segments: [{ type: "end", from: 0, to: 1 }],
  },
];

export const FPS = 30;
export const LEAD_IN_S = 0.35; // silence before each scene's voice
export const TAIL_S = 0.55; // air after it
/** Words per second used only when the voice hasn't been generated yet. */
export const EST_WPS = 2.55;
