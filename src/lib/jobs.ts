import type { RunSpec, SourceInfo } from './engine';

export type Clip = { start: number; end: number };

export const MB = 1024 * 1024;

export const targets = [
  { id: 'discord', label: 'Discord', mb: 10, note: 'Free upload limit' },
  { id: 'whatsapp', label: 'WhatsApp', mb: 16, note: 'Sends as a normal video' },
  { id: 'email', label: 'Email', mb: 25, note: 'Gmail and Outlook attachments' },
] as const;

export type Resolution = 'auto' | 'original' | 1080 | 720 | 480 | 360;

const AUDIO_KBPS = 96;

/** Short side we should scale to, given how many bits each second gets. */
function autoShortSide(videoKbps: number): number {
  if (videoKbps >= 2600) return 1080;
  if (videoKbps >= 1200) return 720;
  if (videoKbps >= 650) return 540;
  if (videoKbps >= 320) return 480;
  return 360;
}

function scaleFilter(info: SourceInfo, shortSide: number | null): string | null {
  const current = Math.min(info.width, info.height);
  if (!shortSide || shortSide >= current) return null;
  // Keep both sides even, which H.264 requires.
  return info.height <= info.width ? `scale=-2:${shortSide}` : `scale=${shortSide}:-2`;
}

function trimArgs(clip: Clip, info: SourceInfo): string[] {
  const args: string[] = [];
  if (clip.start > 0.01) args.push('-ss', clip.start.toFixed(3));
  return args.concat(clip.end < info.duration - 0.01 ? ['-t', (clip.end - clip.start).toFixed(3)] : []);
}

export type ShrinkPlan = {
  spec: RunSpec;
  videoKbps: number;
  shortSide: number;
  tight: boolean;
  alreadyFits: boolean;
};

export function planShrink(opts: {
  info: SourceInfo;
  clip: Clip;
  targetMB: number;
  resolution: Resolution;
  mute: boolean;
  sourceSize: number;
}): ShrinkPlan {
  const { info, clip, targetMB, resolution, mute } = opts;
  const length = Math.max(0.1, clip.end - clip.start);
  const audioKbps = mute || !info.hasAudio ? 0 : AUDIO_KBPS;

  // Leave ~6% for the container and encoder overshoot.
  const budgetKbps = (targetMB * MB * 8 * 0.94) / length / 1000;
  const sourceVideoKbps = Math.max(200, info.bitrate / 1000 - audioKbps);
  const videoKbps = Math.round(Math.max(60, Math.min(budgetKbps - audioKbps, sourceVideoKbps)));

  const current = Math.min(info.width, info.height);
  const shortSide =
    resolution === 'original' ? current : resolution === 'auto' ? Math.min(current, autoShortSide(videoKbps)) : Math.min(current, resolution);

  const filters = [scaleFilter(info, shortSide), 'format=yuv420p'].filter(Boolean).join(',');
  const fps = info.fps > 31 && videoKbps < 1500 ? ['-r', '30'] : [];

  const args = (input: string) => [
    ...trimArgs(clip, info),
    '-i', input,
    '-map', '0:v:0',
    ...(audioKbps ? ['-map', '0:a:0?'] : []),
    '-vf', filters,
    ...fps,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-b:v', `${videoKbps}k`,
    '-maxrate', `${Math.round(videoKbps * 1.25)}k`,
    '-bufsize', `${videoKbps * 2}k`,
    ...(audioKbps ? ['-c:a', 'aac', '-b:a', `${audioKbps}k`, '-ac', '2'] : ['-an']),
    '-movflags', '+faststart',
    '-map_metadata', '-1',
    'out.mp4',
  ];

  const trimmedSourceBytes = opts.sourceSize * (length / info.duration);
  return {
    spec: { args, output: 'out.mp4', mime: 'video/mp4', length },
    videoKbps,
    shortSide,
    tight: videoKbps < 280,
    alreadyFits: trimmedSourceBytes <= targetMB * MB,
  };
}

export function planTrim(info: SourceInfo, clip: Clip, mute: boolean, ext: string): RunSpec {
  const length = Math.max(0.1, clip.end - clip.start);
  const container = ['.mp4', '.mov', '.m4v', '.mkv', '.webm'].includes(ext) ? ext : '.mp4';
  const output = `out${container}`;
  return {
    args: (input) => [
      ...trimArgs(clip, info),
      '-i', input,
      '-map', '0:v:0',
      ...(mute ? ['-an'] : ['-map', '0:a?']),
      '-c', 'copy',
      '-avoid_negative_ts', 'make_zero',
      output,
    ],
    output,
    mime: container === '.webm' ? 'video/webm' : container === '.mkv' ? 'video/x-matroska' : 'video/mp4',
    length,
  };
}

export type GifOptions = { fps: 10 | 15 | 20; width: 320 | 480 | 640; loop: boolean };

export function planGif(info: SourceInfo, clip: Clip, o: GifOptions): RunSpec {
  const length = Math.max(0.1, clip.end - clip.start);
  const width = Math.min(o.width, info.width);
  const graph =
    `fps=${o.fps},scale=${width}:-2:flags=lanczos,split[a][b];` +
    `[a]palettegen=stats_mode=diff:max_colors=192[p];` +
    `[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  return {
    args: (input) => [
      ...trimArgs(clip, info),
      '-i', input,
      '-filter_complex', graph,
      '-loop', o.loop ? '0' : '-1',
      'out.gif',
    ],
    output: 'out.gif',
    mime: 'image/gif',
    length,
  };
}

export type AudioOptions = { kbps: 128 | 192 | 320 };

export function planAudio(info: SourceInfo, clip: Clip, o: AudioOptions): RunSpec {
  const length = Math.max(0.1, clip.end - clip.start);
  return {
    args: (input) => [
      ...trimArgs(clip, info),
      '-i', input,
      '-vn',
      '-c:a', 'libmp3lame',
      '-b:a', `${o.kbps}k`,
      'out.mp3',
    ],
    output: 'out.mp3',
    mime: 'audio/mpeg',
    length,
  };
}
