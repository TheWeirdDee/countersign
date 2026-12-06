# Demo video

The Countersign demo video, built from the real screens: [SCRIPT.md](SCRIPT.md) is the script (narration, captions and what is on screen). [`src/timeline.ts`](src/timeline.ts) holds the same narration and, per scene, the screenshots, camera moves, cursor, underlines and spotlights. It is rendered with [Remotion](https://www.remotion.dev).

This folder isn't part of the pnpm workspace. Install its dependencies with `npm install` here (the versions are in `package.json`).

```
npm run capture                          # real screens from the live testnet site (runs Compare, a payment and the ban scenario)
node scripts/capture.mjs decision <id>   # one decision page
OWNER_COOKIE=... node scripts/capture.mjs local   # the signed-in owner page, from a local dev server on :3911
npm run voice                            # narration with Cartesia; needs CARTESIA_API_KEY in ../.env.local
npm run studio                           # preview and scrub in the browser
npm run render                           # out/countersign-demo.mp4 and out/countersign-demo.srt
```

Scene lengths follow the generated voice (`src/voice.json`), so the picture stays in step with the narration. Before the voice exists, lengths are estimated from word counts.

Captured screens, voice files and renders (`public/shots`, `public/voice`, `out`) are not committed.
