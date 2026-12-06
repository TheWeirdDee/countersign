import React from "react";
import { AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import shotsJson from "../public/shots/shots.json";
import { VOICE } from "./timing";
import { FPS, LEAD_IN_S, SCENES, type Cam, type Focus, type Fx, type Rect, type Scene, type Segment, type ShotSegment } from "./timeline";

type ShotMeta = { file: string; width: number; height: number; rects: Record<string, Rect> };
const SHOTS = shotsJson as unknown as Record<string, ShotMeta>;

const C = {
  canvas: "#080a09",
  ink: "#ededea",
  ink2: "#b9beba",
  muted: "#8d948f",
  line: "#252a26",
  surface: "#101311",
  accent: "#86dcaa",
  ok: "#79d8a0",
  bad: "#ff9a90",
  warn: "#f0c674",
};
const FONT = "'Segoe UI Variable Display', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const MONO = "'Cascadia Mono', Consolas, 'SFMono-Regular', monospace";
const W = 1920;
const H = 1080;
const ease = Easing.bezier(0.45, 0, 0.2, 1);
/** Crossfade length: each segment and scene runs this many frames into the next, which fades in over it. */
const XF = 12;

import { SCENE_FRAMES, captions } from "./timing";

/* ---------- camera ---------- */

function resolve(meta: ShotMeta, f: Focus): Rect {
  if (typeof f === "string") {
    const r = meta.rects[f];
    if (!r) return { x: 0, y: 0, w: W, h: H };
    return r;
  }
  if ("top" in f) return { x: 0, y: f.top, w: W, h: H };
  return f;
}

function camAt(meta: ShotMeta, cams: Cam[], p: number) {
  const view = (c: Cam) => {
    const r = resolve(meta, c.focus);
    const pad = c.pad ?? 80;
    const z = Math.min(c.maxZoom ?? 2.2, Math.max(1, Math.min(W / (r.w + pad * 2), H / (r.h + pad * 2))));
    return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, z };
  };
  let a = cams[0]!;
  let b = cams[cams.length - 1]!;
  for (let i = 0; i < cams.length - 1; i++) if (p >= cams[i]!.at && p <= cams[i + 1]!.at) [a, b] = [cams[i]!, cams[i + 1]!];
  const va = view(a);
  const vb = view(b);
  const t = b.at === a.at ? 1 : ease(Math.min(1, Math.max(0, (p - a.at) / (b.at - a.at))));
  const z = Math.exp(Math.log(va.z) + (Math.log(vb.z) - Math.log(va.z)) * t);
  let cx = va.cx + (vb.cx - va.cx) * t;
  let cy = va.cy + (vb.cy - va.cy) * t;
  // Keep the page filling the frame.
  const hw = W / 2 / z;
  const hh = H / 2 / z;
  cx = Math.min(Math.max(cx, hw), W - hw);
  cy = Math.min(Math.max(cy, hh), Math.max(hh, meta.height - hh));
  return { cx, cy, z };
}

const toScreen = (cam: { cx: number; cy: number; z: number }, x: number, y: number) => ({ x: (x - cam.cx) * cam.z + W / 2, y: (y - cam.cy) * cam.z + H / 2 });

/* ---------- pieces ---------- */

const Label: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ position: "absolute", left: 40, top: 34, padding: "8px 14px", borderRadius: 999, background: "rgba(8,10,9,0.9)", border: `1px solid ${C.line}`, color: C.ink2, fontFamily: FONT, fontSize: 19, backdropFilter: "blur(8px)" }}>
    <span style={{ color: C.accent }}>●</span>&nbsp; {text}
  </div>
);

const Cursor: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <div style={{ position: "absolute", left: x, top: y, transform: `translate(-4px,-2px) scale(${1 - press * 0.15})`, transformOrigin: "4px 2px" }}>
    <svg width="34" height="40" viewBox="0 0 17 20">
      <path d="M1 1 L1 16 L5 12.5 L8 19 L10.5 18 L7.6 11.6 L13 11.6 Z" fill="#fff" stroke="#000" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  </div>
);


/** Draws only the visible part of a screenshot into a frame-sized canvas. A zoomed <img> becomes a layer several
 *  thousand pixels wide, which headless Chrome renders tiled; a 1920x1080 canvas never does. */
const IMAGES = new Map<string, HTMLImageElement>();
function ShotCanvas({ file, cam }: { file: string; cam: { cx: number; cy: number; z: number } }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const [img, setImg] = React.useState<HTMLImageElement | null>(() => IMAGES.get(file) ?? null);
  const [handle] = React.useState(() => (IMAGES.has(file) ? null : delayRender(`load ${file}`)));
  React.useEffect(() => {
    if (img) return;
    const i = new Image();
    i.onload = () => {
      IMAGES.set(file, i);
      setImg(i);
      if (handle !== null) continueRender(handle);
    };
    i.src = staticFile(file);
  }, [file, img, handle]);
  React.useLayoutEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    const ctx = c.getContext("2d")!;
    const k = img.naturalWidth / W; // image px per CSS px (2 for 2x captures)
    const vw = W / cam.z;
    const vh = H / cam.z;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = C.canvas;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (cam.cx - vw / 2) * k, (cam.cy - vh / 2) * k, vw * k, vh * k, 0, 0, W, H);
  });
  return <canvas ref={ref} width={W} height={H} style={{ position: "absolute", inset: 0 }} />;
}

function ShotView({ seg, frames }: { seg: ShotSegment; frames: number }) {
  const frame = useCurrentFrame();
  const meta = SHOTS[seg.shot];
  if (!meta) return <AbsoluteFill style={{ background: C.canvas, color: C.bad, fontFamily: FONT, fontSize: 40, alignItems: "center", justifyContent: "center" }}>missing shot {seg.shot}</AbsoluteFill>;
  const p = frames <= 1 ? 1 : frame / (frames - 1);
  const cam = camAt(meta, seg.cams, p);
  const fx = seg.fx ?? [];
  const R = (t: string | Rect) => (typeof t === "string" ? meta.rects[t] : t);
  const fade = interpolate(frame, [0, XF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ background: C.canvas, opacity: fade, overflow: "hidden" }}>
      <ShotCanvas file={meta.file} cam={cam} />
      {fx.map((f, i) => {
        if (f.kind === "spotlight") {
          const r = R(f.target);
          if (!r) return null;
          const o = interpolate(p, [f.from, f.from + 0.05, f.to - 0.05, f.to], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          const a = toScreen(cam, r.x - 10, r.y - 10);
          return <div key={i} style={{ position: "absolute", left: a.x, top: a.y, width: (r.w + 20) * cam.z, height: (r.h + 20) * cam.z, borderRadius: 14 * cam.z, boxShadow: `0 0 0 4000px rgba(0,0,0,${0.55 * o})`, opacity: 1 }} />;
        }
        if (f.kind === "underline") {
          const r = R(f.target);
          if (!r) return null;
          const t = interpolate(p, [f.at, f.at + 0.08], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
          const a = toScreen(cam, r.x, r.y + r.h + 6);
          return <div key={i} style={{ position: "absolute", left: a.x, top: a.y, width: r.w * cam.z * t, height: Math.max(4, 3 * cam.z), borderRadius: 4, background: f.color ?? C.accent, boxShadow: `0 0 18px ${f.color ?? C.accent}` }} />;
        }
        if (f.kind === "ring") {
          const r = R(f.target);
          if (!r) return null;
          const t = interpolate(p, [f.at, f.at + 0.08], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
          const a = toScreen(cam, r.x - 8, r.y - 8);
          return <div key={i} style={{ position: "absolute", left: a.x, top: a.y, width: (r.w + 16) * cam.z, height: (r.h + 16) * cam.z, borderRadius: 12 * cam.z, border: `3px solid ${f.color ?? C.accent}`, opacity: t, transform: `scale(${1.04 - 0.04 * t})` }} />;
        }
        if (f.kind === "cursor") {
          const to = R(f.to);
          if (!to) return null;
          const from = resolve(meta, f.from);
          const t = interpolate(p, [Math.max(0, f.at - 0.35), f.at], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
          const s = toScreen(cam, from.x + (to.x + to.w / 2 - from.x) * t, from.y + (to.y + to.h / 2 - from.y) * t);
          const press = f.click ? interpolate(p, [f.at, f.at + 0.03, f.at + 0.08], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
          const ripple = f.click ? interpolate(p, [f.at, f.at + 0.15], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
          return (
            <React.Fragment key={i}>
              {ripple > 0 && ripple < 1 && <div style={{ position: "absolute", left: s.x - 40 * ripple, top: s.y - 40 * ripple, width: 80 * ripple, height: 80 * ripple, borderRadius: 999, border: `3px solid rgba(255,255,255,${1 - ripple})` }} />}
              <Cursor x={s.x} y={s.y} press={press} />
            </React.Fragment>
          );
        }
        return null;
      })}
      {seg.label && <Label text={seg.label} />}
    </AbsoluteFill>
  );
}

function Kinetic({ lines, frames }: { lines: Array<{ text: string; at: number; tone?: string }>; frames: number }) {
  const frame = useCurrentFrame();
  const p = frame / frames;
  const out = interpolate(frame, [0, XF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 30%, #12261a 0%, ${C.canvas} 60%)`, justifyContent: "center", paddingLeft: 180, opacity: out }}>
      {lines.map((l, i) => {
        const t = interpolate(p, [l.at, l.at + 0.12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
        const later = lines.slice(i + 1).some((n) => p > n.at + 0.05);
        return (
          <div key={i} style={{ fontFamily: FONT, fontWeight: 650, fontSize: 92, letterSpacing: -2.5, lineHeight: 1.12, color: l.tone === "accent" ? C.accent : later ? C.muted : C.ink, opacity: t, transform: `translateY(${(1 - t) * 26}px)`, filter: `blur(${(1 - t) * 8}px)` }}>
            {l.text}
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

function Terminal({ seg, frames }: { seg: Extract<Segment, { type: "terminal" }>; frames: number }) {
  const frame = useCurrentFrame();
  const p = frame / frames;
  const inT = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: "clamp", easing: ease });
  const out = interpolate(frame, [0, XF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const tone = (t?: string) => (t === "ok" ? C.ok : t === "bad" ? C.bad : t === "dim" ? C.muted : C.ink);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 20%, #10201a 0%, ${C.canvas} 65%)`, alignItems: "center", justifyContent: "center", opacity: out }}>
      <div style={{ width: 1500, borderRadius: 18, border: `1px solid ${C.line}`, background: "#0c0f0d", boxShadow: "0 40px 120px rgba(0,0,0,.7)", transform: `scale(${0.96 + 0.04 * inT})`, opacity: inT, overflow: "hidden" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "16px 22px", borderBottom: `1px solid ${C.line}` }}>
          {[0, 1, 2].map((i) => <span key={i} style={{ width: 13, height: 13, borderRadius: 99, background: C.line }} />)}
          <span style={{ marginLeft: 14, color: C.muted, fontFamily: MONO, fontSize: 20 }}>{seg.title}</span>
        </div>
        <div style={{ padding: "30px 36px", fontFamily: MONO, fontSize: 27, lineHeight: 1.8 }}>
          {seg.lines.map((l, i) => {
            const t = interpolate(p, [0.08 + i * 0.13, 0.16 + i * 0.13], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            return <div key={i} style={{ color: tone(l.tone), opacity: t, whiteSpace: "pre" }}>{l.text}</div>;
          })}
        </div>
      </div>
      <div style={{ marginTop: 26, color: C.muted, fontFamily: FONT, fontSize: 20 }}>{seg.note}</div>
    </AbsoluteFill>
  );
}

function Hood({ frames }: { frames: number }) {
  const frame = useCurrentFrame();
  const p = frame / frames;
  const cards = [
    ["Web Bot Auth", "Signed requests, RFC 9421"],
    ["Concordium ID", "Verified owners, ZK age proofs"],
    ["Agent Registry", "CIS-8 key binding, CIS-8004"],
    ["Sponsored x402", "Pay per request, fee covered"],
    ["MCP", "Registry reads, agent tools"],
  ];
  const nums: Array<[string, number, number, string]> = [
    ["impostors refused", 30, 30, "/30"],
    ["valid agents refused", 0, 30, "/30"],
    ["per check, warm", 11, 0, " ms"],
  ];
  const out = interpolate(frame, [0, XF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 10%, #12261a 0%, ${C.canvas} 60%)`, padding: "120px 150px", fontFamily: FONT, opacity: out }}>
      <div style={{ fontSize: 76, fontWeight: 650, letterSpacing: -2, color: C.ink }}>Under the hood</div>
      <div style={{ display: "flex", gap: 22, marginTop: 50 }}>
        {cards.map(([t, d], i) => {
          const a = interpolate(p, [0.04 + i * 0.07, 0.14 + i * 0.07], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
          return (
            <div key={t} style={{ flex: 1, padding: "28px 26px", borderRadius: 16, border: `1px solid ${C.line}`, background: C.surface, opacity: a, transform: `translateY(${(1 - a) * 24}px)` }}>
              <div style={{ fontSize: 30, fontWeight: 600, color: C.ink }}>{t}</div>
              <div style={{ fontSize: 21, color: C.muted, marginTop: 10 }}>{d}</div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 22, marginTop: 70 }}>
        {nums.map(([label, n, , suffix], i) => {
          const a = interpolate(p, [0.5 + i * 0.12, 0.62 + i * 0.12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
          return (
            <div key={label} style={{ flex: 1, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
              <div style={{ fontSize: 120, fontWeight: 650, letterSpacing: -4, color: C.ink, fontVariantNumeric: "tabular-nums" }}>
                {Math.round(n * a)}
                <span style={{ color: C.muted, fontSize: 64 }}>{suffix}</span>
              </div>
              <div style={{ fontSize: 26, color: C.ink2, borderTop: `1px solid ${C.line}`, paddingTop: 16 }}>{label}</div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", bottom: 150, left: 150, fontSize: 19, color: C.muted }}>Measured on Concordium testnet, 5 December 2026 · RESULTS.md</div>
    </AbsoluteFill>
  );
}

function End({ frames }: { frames: number }) {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: "clamp", easing: ease });
  const b = interpolate(frame, [14, 34], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const c = interpolate(frame, [30, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  void frames;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, #12261a 0%, ${C.canvas} 60%)`, alignItems: "center", justifyContent: "center", fontFamily: FONT }}>
      <div style={{ display: "flex", alignItems: "center", gap: 26, opacity: a, transform: `scale(${0.94 + 0.06 * a})` }}>
        <svg width="96" height="96" viewBox="0 0 32 32">
          <rect width="32" height="32" rx="8" fill={C.ink} />
          <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke={C.canvas} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span style={{ fontSize: 110, fontWeight: 650, letterSpacing: -3, color: C.ink }}>Countersign</span>
      </div>
      <div style={{ marginTop: 34, fontSize: 46, fontWeight: 600, letterSpacing: -1, opacity: b, textAlign: "center" }}>
        <span style={{ color: C.ink }}>Let verified agents in.</span> <span style={{ color: C.muted }}>Know who answers for them.</span>
      </div>
      <div style={{ marginTop: 44, fontSize: 26, color: C.ink2, opacity: c, textAlign: "center", lineHeight: 1.6 }}>
        countersign-live.vercel.app
        <br />
        github.com/TheWeirdDee/countersign
      </div>
    </AbsoluteFill>
  );
}

function Caption({ text }: { text: string }) {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, display: "flex", justifyContent: "center", opacity: a }}>
      <div style={{ maxWidth: 1480, padding: "14px 28px", borderRadius: 14, background: "rgba(0,0,0,0.72)", color: "#fff", fontFamily: FONT, fontSize: 40, fontWeight: 600, lineHeight: 1.3, textAlign: "center", letterSpacing: -0.3 }}>{text}</div>
    </div>
  );
}

function SceneView({ scene, frames }: { scene: Scene; frames: number }) {
  const caps = captions(scene);
  const voice = VOICE[scene.id];
  return (
    <AbsoluteFill style={{ background: C.canvas }}>
      {scene.segments.map((seg, i) => {
        const from = Math.round(seg.from * frames);
        const dur = Math.max(1, Math.round(seg.to * frames) - from) + (i < scene.segments.length - 1 ? XF : 0);
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            {seg.type === "shot" ? <ShotView seg={seg} frames={dur} /> : seg.type === "kinetic" ? <Kinetic lines={seg.lines} frames={dur} /> : seg.type === "terminal" ? <Terminal seg={seg} frames={dur} /> : seg.type === "hood" ? <Hood frames={dur} /> : <End frames={dur} />}
          </Sequence>
        );
      })}
      {voice && (
        <Sequence from={Math.round(LEAD_IN_S * FPS)}>
          <Audio src={staticFile(voice.file)} />
        </Sequence>
      )}
      {caps.map((c, i) => (
        <Sequence key={`c${i}`} from={Math.round(c.start * FPS)} durationInFrames={Math.max(1, Math.round((c.end - c.start) * FPS))}>
          <Caption text={c.text} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

export const DemoVideo: React.FC = () => {
  const { fps } = useVideoConfig();
  void fps;
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.canvas }}>
      {SCENES.map((s, i) => {
        const from = at;
        at += SCENE_FRAMES[i]!;
        return (
          <Sequence key={s.id} from={from} durationInFrames={SCENE_FRAMES[i]! + (i < SCENES.length - 1 ? XF : 0)}>
            <SceneView scene={s} frames={SCENE_FRAMES[i]!} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

