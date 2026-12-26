<div align="center">

# Swift Compress

**Make any video small enough to send.**

Shrink a clip to fit WhatsApp, Discord or email, cut out the part you want, turn it into a GIF or pull out the sound as an MP3.
Everything runs in your browser. Your video is never uploaded anywhere.

[**Open Swift Compress**](https://saju-john-sj.github.io/swift-compress-studio/) &nbsp;&nbsp;|&nbsp;&nbsp; [Report a problem](https://github.com/saju-john-sj/swift-compress-studio/issues)

<img src="docs/editor.png" alt="Swift Compress with a clip open, the yellow trim handles set and the size ruler at 16 MB" width="900">

</div>

## Why

Most "free video compressor" sites upload your file to a server, add a watermark, or ask you to sign up. Swift Compress does none of that. It loads [FFmpeg](https://ffmpeg.org) compiled to WebAssembly into the page, so the work happens on your own computer or phone. Once the page has loaded you can turn off Wi‑Fi and it keeps working.

## What it does

| Tool | What you get |
| --- | --- |
| **Shrink** | Pick a size limit (Discord 10 MB, WhatsApp 16 MB, Email 25 MB, or any number) and get an MP4 that lands just under it. Swift Compress works out the bitrate and picks a sensible resolution for you. |
| **Cut** | Keep only the part between the handles. No re-encoding, so it takes seconds and the quality stays exactly the same. |
| **GIF** | A looping GIF with a proper colour palette, at 320, 480 or 640 px wide. |
| **MP3** | Just the sound, at 128, 192 or 320 kbps. |

It also:

- reads MP4, MOV, WebM, MKV, AVI and most phone recordings, including portrait video
- opens large files without loading them into memory first
- shows a filmstrip of the clip so trimming is easy, with keyboard support (<kbd>Space</kbd> plays, <kbd>I</kbd> and <kbd>O</kbd> set the start and end, arrow keys nudge a handle)
- lets you share the result straight to another app on phones that support it
- works on a phone screen as well as a desktop

<p align="center">
  <img src="docs/landing.png" alt="The Swift Compress start page" width="640">
  &nbsp;
  <img src="docs/mobile.png" alt="Swift Compress on a phone" width="180">
</p>

## How the size targeting works

For a target of *T* megabytes and a clip of *D* seconds, the video gets
`T × 8 × 0.94 ÷ D − audio` kilobits per second. The 6% held back covers the MP4 container and normal encoder overshoot, so the file comes in under the limit. The resolution is then chosen from that bitrate: plenty of bits keeps 1080p, fewer drops to 720p, 540p, 480p or 360p so the picture stays clean instead of blocky. You can always pick the resolution yourself.

If a clip is long and the limit is small, Swift Compress tells you before you start, and suggests cutting it shorter.

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/saju-john-sj/swift-compress-studio.git
cd swift-compress-studio
npm install
npm run dev
```

Then open the address Vite prints, usually `http://localhost:5173`.

To make a production build in `dist/`:

```bash
npm run build
```

The build is a plain static site, so any static host works. This repository deploys itself to GitHub Pages on every push to `main` (see `.github/workflows/deploy.yml`). No special server headers are needed, because Swift Compress uses the single-threaded FFmpeg build.

## How it is built

- [React](https://react.dev) and [TypeScript](https://www.typescriptlang.org), bundled with [Vite](https://vite.dev)
- [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) for all video work, run in a Web Worker so the page stays responsive
- The FFmpeg core and the [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) typeface are served from the site itself, so the app makes no requests to anyone else

```
src/
  lib/engine.ts      loads FFmpeg, reads the file, runs jobs, reports progress
  lib/jobs.ts        turns your choices into FFmpeg commands
  components/        the size ruler and the trimming timeline
  App.tsx            the start page and the editor
```

## Limits

- Speed depends on your device. Shrinking at 720p runs at around real time on a typical laptop, so a one-minute clip takes about a minute. 1080p and phones are slower; a lower resolution is the quickest fix.
- Browsers cap how much memory a tab can use, so very long, high-resolution clips may fail on phones. Cutting first helps.
- The Cut tool snaps to the nearest keyframe, so it can start a moment early. Use Shrink if you need a frame-exact start.

## Contributing

Bug reports and pull requests are welcome. If a file will not open, please say what made it (phone model, app or camera) so it can be reproduced.

## Licence

[MIT](LICENSE) © Saju John
