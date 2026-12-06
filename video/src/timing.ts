import voiceJson from "./voice.json";
import { EST_WPS, FPS, LEAD_IN_S, SCENES, TAIL_S, type Scene } from "./timeline";

export const VOICE = voiceJson as Record<string, { file: string; seconds: number }>;

const voiceSeconds = (s: Scene) => VOICE[s.id]?.seconds ?? s.narration.split(/\s+/).length / EST_WPS;
export const sceneSeconds = (s: Scene) => LEAD_IN_S + voiceSeconds(s) + TAIL_S;
export const SCENE_FRAMES = SCENES.map((s) => Math.round(sceneSeconds(s) * FPS));
export const TOTAL_FRAMES = SCENE_FRAMES.reduce((a, b) => a + b, 0);

/** Caption chunks: sentences, long ones split at commas, timed by length across the scene's voice. */
export function captions(s: Scene) {
  const parts = s.narration
    .split(/(?<=[.:!?])\s+/)
    .flatMap((p) => (p.length > 90 ? p.split(/(?<=,)\s+/) : [p]))
    .reduce<string[]>((acc, p) => {
      const last = acc[acc.length - 1];
      if (last && last.length + p.length < 70 && !/[.:!?]$/.test(last)) acc[acc.length - 1] = `${last} ${p}`;
      else acc.push(p);
      return acc;
    }, []);
  const total = parts.reduce((a, p) => a + p.length, 0);
  let t = LEAD_IN_S;
  return parts.map((text) => {
    const d = (text.length / total) * voiceSeconds(s);
    const c = { text, start: t, end: t + d };
    t += d;
    return c;
  });
}

/** SubRip captions for the whole video, from the same timing as the burned-in captions. */
export function srt() {
  let at = 0;
  let n = 0;
  const ts = (x: number) => new Date(Math.round(x * 1000)).toISOString().slice(11, 23).replace(".", ",");
  const out: string[] = [];
  SCENES.forEach((s, i) => {
    for (const c of captions(s)) out.push(`${++n}\n${ts(at + c.start)} --> ${ts(at + c.end)}\n${c.text}\n`);
    at += SCENE_FRAMES[i]! / FPS;
  });
  return out.join("\n");
}
