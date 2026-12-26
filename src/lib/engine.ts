import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';

/**
 * A thin, queue-friendly wrapper around ffmpeg.wasm.
 *
 * The source file is mounted read-only with WORKERFS, so even a 2 GB clip is
 * read straight from disk in slices instead of being copied into memory.
 */

export type SourceInfo = {
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  hasAudio: boolean;
  bitrate: number; // bits per second, whole file
};

export type ProgressFn = (fraction: number) => void;

const coreBase = new URL(`${import.meta.env.BASE_URL}ffmpeg/`, window.location.href).href;

let ffmpeg: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;
let mountedFile: File | null = null;
let mountedPath = '';
let logLines: string[] = [];
let onLogTime: ((seconds: number) => void) | null = null;

function parseTime(line: string): number | null {
  const match = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export function loadEngine(): Promise<FFmpeg> {
  if (ffmpeg?.loaded) return Promise.resolve(ffmpeg);
  if (loading) return loading;

  loading = (async () => {
    const instance = new FFmpeg();
    instance.on('log', ({ message }) => {
      logLines.push(message);
      if (logLines.length > 400) logLines = logLines.slice(-200);
      const t = parseTime(message);
      if (t !== null && onLogTime) onLogTime(t);
    });
    await instance.load({
      coreURL: `${coreBase}ffmpeg-core.js`,
      wasmURL: `${coreBase}ffmpeg-core.wasm`,
    });
    ffmpeg = instance;
    return instance;
  })();

  loading.catch(() => undefined).finally(() => {
    loading = null;
  });
  return loading;
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '';
}

async function mount(file: File): Promise<string> {
  const ff = await loadEngine();
  if (mountedFile === file) return mountedPath;

  if (mountedFile) {
    await ff.unmount('/in').catch(() => undefined);
  } else {
    await ff.createDir('/in').catch(() => undefined);
  }
  // Re-wrap under a plain name. This is a Blob view, not a copy.
  const safe = new File([file], `source${extensionOf(file.name)}`, { type: file.type });
  await ff.mount(FFFSType.WORKERFS, { files: [safe] }, '/in');
  mountedFile = file;
  mountedPath = `/in/${safe.name}`;
  return mountedPath;
}

function lastError(): string {
  const useful = logLines
    .filter((l) => /error|invalid|no such|unknown|not supported|could not/i.test(l))
    .slice(-2);
  return useful.join(' ').trim();
}

export async function probe(file: File): Promise<SourceInfo> {
  const ff = await loadEngine();
  const path = await mount(file);
  logLines = [];
  const code = await ff.ffprobe([
    '-v', 'error',
    '-show_format',
    '-show_streams',
    '-of', 'json',
    path,
    '-o', '/probe.json',
  ]);
  let json: any;
  try {
    const raw = await ff.readFile('/probe.json', 'utf8');
    json = JSON.parse(raw as string);
    await ff.deleteFile('/probe.json').catch(() => undefined);
  } catch {
    throw new Error('This file could not be read as a video.');
  }
  if (code !== 0 && !json?.streams?.length) {
    throw new Error('This file could not be read as a video.');
  }

  const streams: any[] = json.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  if (!video) throw new Error('There is no video track in this file.');

  const rotation = Math.abs(
    Number(
      video.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ??
        video.tags?.rotate ??
        0,
    ),
  );
  const swap = rotation === 90 || rotation === 270;
  const [num, den] = String(video.avg_frame_rate || video.r_frame_rate || '30/1').split('/').map(Number);
  const fps = den ? num / den : num || 30;
  const duration = Number(json.format?.duration ?? video.duration ?? 0);
  if (!duration || !Number.isFinite(duration)) throw new Error('This video has no readable length.');

  const width = Number(video.width) || 0;
  const height = Number(video.height) || 0;

  return {
    duration,
    width: swap ? height : width,
    height: swap ? width : height,
    fps: Number.isFinite(fps) && fps > 0 ? Math.min(fps, 120) : 30,
    videoCodec: String(video.codec_name ?? 'unknown'),
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
    bitrate: Number(json.format?.bit_rate) || (file.size * 8) / duration,
  };
}

/** Grabs `count` small JPEG frames spread across the clip, for the filmstrip. */
export async function thumbnails(
  file: File,
  duration: number,
  count: number,
  onFrame: (index: number, url: string) => void,
) {
  const ff = await loadEngine();
  const path = await mount(file);
  for (let i = 0; i < count; i++) {
    if (mountedFile !== file) return; // a new file was opened meanwhile
    const at = Math.min(duration - 0.05, (duration * (i + 0.5)) / count);
    const out = `/thumb${i}.jpg`;
    const code = await ff.exec([
      '-ss', at.toFixed(3),
      '-i', path,
      '-frames:v', '1',
      '-vf', 'scale=-2:120',
      '-q:v', '6',
      out,
    ]);
    if (code !== 0) continue;
    try {
      const data = (await ff.readFile(out)) as Uint8Array;
      await ff.deleteFile(out);
      onFrame(i, URL.createObjectURL(new Blob([data.slice()], { type: 'image/jpeg' })));
    } catch {
      /* a missing frame just stays blank */
    }
  }
}

export type RunSpec = {
  args: (input: string) => string[];
  output: string;
  mime: string;
  /** Seconds of output, used to turn ffmpeg's clock into a percentage. */
  length: number;
};

export async function run(file: File, spec: RunSpec, onProgress: ProgressFn): Promise<Blob> {
  const ff = await loadEngine();
  const path = await mount(file);
  logLines = [];
  onLogTime = (t) => onProgress(Math.max(0, Math.min(0.995, t / Math.max(spec.length, 0.01))));
  try {
    const code = await ff.exec(spec.args(path));
    if (code !== 0) {
      const detail = lastError();
      throw new Error(detail ? `The export stopped: ${detail}` : 'The export stopped before it finished.');
    }
    const data = (await ff.readFile(spec.output)) as Uint8Array;
    await ff.deleteFile(spec.output).catch(() => undefined);
    if (!data.byteLength) throw new Error('The export finished but produced an empty file.');
    onProgress(1);
    return new Blob([data.slice()], { type: spec.mime });
  } finally {
    onLogTime = null;
  }
}

/** Stops whatever is running. The engine reloads itself on the next call. */
export function cancel() {
  ffmpeg?.terminate();
  ffmpeg = null;
  loading = null;
  mountedFile = null;
  mountedPath = '';
  onLogTime = null;
}
