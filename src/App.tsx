import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cancel, probe, run, thumbnails, type SourceInfo, type RunSpec } from './lib/engine';
import {
  planAudio,
  planGif,
  planShrink,
  planTrim,
  targets,
  MB,
  type AudioOptions,
  type Clip,
  type GifOptions,
  type Resolution,
} from './lib/jobs';
import { baseName, extension, formatBytes, formatDuration, formatTime } from './lib/format';
import { SizeRuler } from './components/SizeRuler';
import { Timeline } from './components/Timeline';

export const REPO_URL = 'https://github.com/saju-john-sj/swift-compress-studio';

type Tool = 'shrink' | 'trim' | 'gif' | 'audio';
type Loaded = { file: File; url: string; info: SourceInfo };
type Result = { blob: Blob; url: string; name: string; tool: Tool; seconds: number };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number; startedAt: number; label: string }
  | { state: 'done'; result: Result }
  | { state: 'error'; message: string };

const THUMB_COUNT = 10;

const tools: { id: Tool; label: string; hint: string }[] = [
  { id: 'shrink', label: 'Shrink', hint: 'Fit a size limit' },
  { id: 'trim', label: 'Cut', hint: 'Keep a part, instantly' },
  { id: 'gif', label: 'GIF', hint: 'Loop it, no sound' },
  { id: 'audio', label: 'MP3', hint: 'Keep only the sound' },
];

export default function App() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const open = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setOpenError(null);
    setReading(file.name);
    try {
      const info = await probe(file);
      setLoaded((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { file, url: URL.createObjectURL(file), info };
      });
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'This file could not be opened.');
    } finally {
      setReading(null);
    }
  }, []);

  // Drop a file anywhere on the page.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      open(e.dataTransfer?.files?.[0]);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [open]);

  return (
    <div className={`app${dragging ? ' is-dragging' : ''}`}>
      <header className="masthead">
        <a className="wordmark" href="./" aria-label="Swift Compress, start over">
          <Logo />
          <span>Swift Compress</span>
        </a>
        <nav>
          <a href={REPO_URL} className="quiet-link">
            Source on GitHub
          </a>
        </nav>
      </header>

      {loaded ? (
        <Editor key={loaded.url} loaded={loaded} onOpen={open} reading={reading} openError={openError} />
      ) : (
        <Landing onOpen={open} reading={reading} error={openError} />
      )}

      <footer className="colophon">
        <p>
          Made by Saju John. Free and open source under the MIT licence. Video processing runs on{' '}
          <a href="https://ffmpeg.org">FFmpeg</a>, compiled to WebAssembly.
        </p>
      </footer>

      {dragging && (
        <div className="drop-veil" aria-hidden="true">
          <p>Drop to open</p>
        </div>
      )}
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <rect x="2" y="7" width="22" height="18" rx="3" fill="currentColor" opacity=".18" />
      <rect x="2" y="7" width="22" height="18" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10 12.5v7l6-3.5z" fill="currentColor" />
      <path d="M27 9v14M30 12v8" stroke="var(--blade)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function FilePicker({ onOpen, children, className }: { onOpen: (f?: File) => void; children: React.ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="video/*,.mkv,.mov,.avi,.m4v,.3gp,.flv,.wmv,.ts,.mts"
        hidden
        onChange={(e) => {
          onOpen(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */

function Landing({ onOpen, reading, error }: { onOpen: (f?: File) => void; reading: string | null; error: string | null }) {
  return (
    <main className="landing">
      <section className="pitch">
        <h1>Make any video small enough to send.</h1>
        <p className="lede">
          Shrink a clip to fit WhatsApp, Discord or email. Cut out the part you want, or turn it into a GIF. It all
          happens in this tab, so your video never leaves your device.
        </p>
      </section>

      <section className={`sheet drop${reading ? ' is-busy' : ''}`} aria-live="polite">
        {reading ? (
          <div className="reading">
            <span className="spinner" aria-hidden="true" />
            <p className="reading-title">Opening {reading}</p>
            <p className="fine">The first time, your browser downloads the converter (about 34 MB). After that it is instant.</p>
          </div>
        ) : (
          <>
            <p className="drop-title">Drop a video here</p>
            <FilePicker onOpen={onOpen} className="button button-primary">
              Choose a video
            </FilePicker>
            <p className="fine">MP4, MOV, WebM, MKV, AVI and most phone recordings.</p>
            {error && (
              <p className="error-line" role="alert">
                {error} Try another file, or export it again from the app that made it.
              </p>
            )}
          </>
        )}
      </section>

      <section className="limits" aria-label="Common upload limits">
        <SizeRuler max={30} />
        <dl className="limit-notes">
          {targets.map((t) => (
            <div key={t.id}>
              <dt>
                {t.label} <strong>{t.mb} MB</strong>
              </dt>
              <dd>{t.note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="facts">
        <div>
          <h2>Nothing is uploaded</h2>
          <p>There is no server. The page loads once, then works on your files locally, even with Wi‑Fi off.</p>
        </div>
        <div>
          <h2>Hits the size you ask for</h2>
          <p>Pick a limit and Swift Compress works out the bitrate and resolution that land just under it.</p>
        </div>
        <div>
          <h2>No sign-up, no watermark</h2>
          <p>Open the page, drop a file, download the result. That is the whole thing.</p>
        </div>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */

function Editor({
  loaded,
  onOpen,
  reading,
  openError,
}: {
  loaded: Loaded;
  onOpen: (f?: File) => void;
  reading: string | null;
  openError: string | null;
}) {
  const { file, info, url } = loaded;
  const ext = extension(file.name);
  const video = useRef<HTMLVideoElement>(null);
  const [playable, setPlayable] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [clip, setClip] = useState<Clip>({ start: 0, end: info.duration });
  const [thumbs, setThumbs] = useState<(string | undefined)[]>(() => Array(THUMB_COUNT).fill(undefined));
  const [tool, setTool] = useState<Tool>('shrink');
  const [job, setJob] = useState<Job>({ state: 'idle' });

  // Shrink options
  const sourceMB = file.size / MB;
  // Default to WhatsApp, or the largest common limit the file is already over.
  const [targetMB, setTargetMB] = useState<number>(() => {
    if (sourceMB > 16) return 16;
    const below = [...targets].reverse().find((t) => t.mb < sourceMB);
    return below ? below.mb : Math.max(1, Math.round(sourceMB / 2));
  });
  const [resolution, setResolution] = useState<Resolution>('auto');
  const [mute, setMute] = useState(false);
  // GIF and audio options
  const [gif, setGif] = useState<GifOptions>({ fps: 15, width: 480, loop: true });
  const [audio, setAudio] = useState<AudioOptions>({ kbps: 192 });

  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    thumbnails(file, info.duration, THUMB_COUNT, (i, src) => {
      made.push(src);
      if (alive) setThumbs((prev) => prev.map((p, j) => (j === i ? src : p)));
    }).catch(() => undefined);
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [file, info.duration]);

  // Keep playback inside the clip.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const tick = () => {
      setCurrent(v.currentTime);
      if (!v.paused && v.currentTime >= clip.end) {
        v.currentTime = clip.start;
      }
    };
    v.addEventListener('timeupdate', tick);
    return () => v.removeEventListener('timeupdate', tick);
  }, [clip]);

  const seek = (t: number) => {
    setCurrent(t);
    if (video.current && playable) video.current.currentTime = t;
  };

  const togglePlay = () => {
    const v = video.current;
    if (!v || !playable) return;
    if (v.paused) {
      if (v.currentTime < clip.start || v.currentTime >= clip.end - 0.05) v.currentTime = clip.start;
      v.play().catch(() => setPlayable(false));
    } else v.pause();
  };

  const shrink = useMemo(
    () => planShrink({ info, clip, targetMB, resolution, mute, sourceSize: file.size }),
    [info, clip, targetMB, resolution, mute, file.size],
  );

  const length = clip.end - clip.start;
  const isTrimmed = clip.start > 0.05 || clip.end < info.duration - 0.05;

  const plan = (): { spec: RunSpec; name: string } => {
    const stem = baseName(file.name);
    switch (tool) {
      case 'shrink':
        return { spec: shrink.spec, name: `${stem}-${targetMB}mb.mp4` };
      case 'trim': {
        const spec = planTrim(info, clip, mute, ext);
        return { spec, name: `${stem}-cut${spec.output.slice(3)}` };
      }
      case 'gif':
        return { spec: planGif(info, clip, gif), name: `${stem}.gif` };
      case 'audio':
        return { spec: planAudio(info, clip, audio), name: `${stem}.mp3` };
    }
  };

  const exportNow = async () => {
    const { spec, name } = plan();
    video.current?.pause();
    const startedAt = performance.now();
    const label = tools.find((t) => t.id === tool)!.label;
    setJob({ state: 'running', progress: 0, startedAt, label });
    try {
      const blob = await run(file, spec, (progress) =>
        setJob((j) => (j.state === 'running' ? { ...j, progress } : j)),
      );
      setJob((prev) => {
        if (prev.state === 'done') URL.revokeObjectURL(prev.result.url);
        return {
          state: 'done',
          result: { blob, url: URL.createObjectURL(blob), name, tool, seconds: (performance.now() - startedAt) / 1000 },
        };
      });
    } catch (err) {
      setJob((j) =>
        j.state === 'idle' ? j : { state: 'error', message: err instanceof Error ? err.message : 'The export stopped.' },
      );
    }
  };

  const stop = () => {
    cancel();
    setJob({ state: 'idle' });
  };

  // Keyboard: space plays, I and O set the clip edges.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, button, [role="slider"]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'i' || e.key === 'I') {
        setClip((c) => ({ ...c, start: Math.min(current, c.end - 0.2) }));
      } else if (e.key === 'o' || e.key === 'O') {
        setClip((c) => ({ ...c, end: Math.max(current, c.start + 0.2) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const busy = job.state === 'running';
  const poster = thumbs[Math.floor(THUMB_COUNT / 2)] ?? thumbs.find(Boolean);

  return (
    <main className="editor">
      <section className="stage" aria-label="Preview">
        <div className="screen" style={{ aspectRatio: `${info.width} / ${info.height}` }}>
          {playable ? (
            <video
              ref={video}
              src={url}
              playsInline
              preload="metadata"
              onClick={togglePlay}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => setPlayable(false)}
            />
          ) : (
            <div className="still" style={poster ? { backgroundImage: `url(${poster})` } : undefined}>
              <p>Your browser can't play this format, but Swift Compress can still convert it.</p>
            </div>
          )}
        </div>

        <div className="transport">
          <button
            type="button"
            className="play"
            onClick={togglePlay}
            disabled={!playable}
            aria-label={playing ? 'Pause' : 'Play the selected part'}
          >
            {playing ? (
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="5" y="4" width="3.5" height="12" rx="1" />
                <rect x="11.5" y="4" width="3.5" height="12" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M6 4.2v11.6c0 .6.7 1 1.2.6l9-5.8a.7.7 0 0 0 0-1.2l-9-5.8C6.7 3.2 6 3.6 6 4.2z" />
              </svg>
            )}
          </button>
          <p className="clock">
            <span>{formatTime(current, true)}</span>
            <span className="clock-total"> of {formatTime(info.duration, true)}</span>
          </p>
          <p className="selection-readout">
            {isTrimmed ? (
              <>
                Keeping {formatTime(clip.start, true)} to {formatTime(clip.end, true)}, {formatDuration(length)}{' '}
                <button type="button" className="link-button" onClick={() => setClip({ start: 0, end: info.duration })}>
                  Reset
                </button>
              </>
            ) : (
              'Drag the yellow handles to keep only part of the clip'
            )}
          </p>
        </div>

        <Timeline duration={info.duration} clip={clip} current={current} thumbs={thumbs} onClip={setClip} onSeek={seek} />

        <div className="file-meta">
          <p className="file-name" title={file.name}>
            {file.name}
          </p>
          <ul>
            <li>{formatBytes(file.size)}</li>
            <li>
              {info.width}×{info.height}
            </li>
            <li>{formatDuration(info.duration)}</li>
            <li>{Math.round(info.fps)} fps</li>
            {!info.hasAudio && <li>No sound</li>}
          </ul>
          <FilePicker onOpen={onOpen} className="button button-quiet">
            {reading ? 'Opening…' : 'Open another'}
          </FilePicker>
          {openError && (
            <p className="error-line" role="alert">
              {openError}
            </p>
          )}
        </div>
      </section>

      <section className="sheet panel" aria-label="Export settings">
        <div className="tabs" role="tablist" aria-label="What to make">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tool === t.id}
              className="tab"
              disabled={busy}
              onClick={() => {
                setTool(t.id);
                if (job.state === 'error') setJob({ state: 'idle' });
              }}
            >
              <span className="tab-label">{t.label}</span>
              <span className="tab-hint">{t.hint}</span>
            </button>
          ))}
        </div>

        <div className="panel-body" role="tabpanel">
          {tool === 'shrink' && (
            <ShrinkOptions
              targetMB={targetMB}
              setTargetMB={setTargetMB}
              sourceMB={sourceMB * (length / info.duration)}
              resolution={resolution}
              setResolution={setResolution}
              mute={mute}
              setMute={setMute}
              hasAudio={info.hasAudio}
              plan={shrink}
              info={info}
            />
          )}
          {tool === 'trim' && (
            <div className="options">
              <p className="explain">
                Saves the part between the yellow handles without re-encoding, so it takes seconds and keeps the original
                quality. Cuts land on the nearest keyframe, which can be up to a second or two early.
              </p>
              {info.hasAudio && <Toggle label="Remove the sound" checked={mute} onChange={setMute} />}
              <Estimate label="Output" value={`About ${formatBytes(file.size * (length / info.duration))}`} />
            </div>
          )}
          {tool === 'gif' && (
            <div className="options">
              <Segmented
                label="Width"
                value={gif.width}
                options={[320, 480, 640].map((w) => ({ value: w as GifOptions['width'], label: `${w} px` }))}
                onChange={(width) => setGif({ ...gif, width })}
              />
              <Segmented
                label="Smoothness"
                value={gif.fps}
                options={[
                  { value: 10 as const, label: '10 fps' },
                  { value: 15 as const, label: '15 fps' },
                  { value: 20 as const, label: '20 fps' },
                ]}
                onChange={(fps) => setGif({ ...gif, fps })}
              />
              <Toggle label="Loop forever" checked={gif.loop} onChange={(loop) => setGif({ ...gif, loop })} />
              {length > 12 ? (
                <p className="warn">GIFs grow fast. {formatDuration(length)} is long, so try cutting it under 10 seconds.</p>
              ) : (
                <p className="explain">Short loops of 2 to 8 seconds look best and stay small.</p>
              )}
            </div>
          )}
          {tool === 'audio' && (
            <div className="options">
              {info.hasAudio ? (
                <>
                  <Segmented
                    label="Quality"
                    value={audio.kbps}
                    options={[
                      { value: 128 as const, label: '128 kbps' },
                      { value: 192 as const, label: '192 kbps' },
                      { value: 320 as const, label: '320 kbps' },
                    ]}
                    onChange={(kbps) => setAudio({ kbps })}
                  />
                  <Estimate label="Output" value={`About ${formatBytes((audio.kbps * 1000 * length) / 8)}`} />
                </>
              ) : (
                <p className="warn">This video has no sound to save.</p>
              )}
            </div>
          )}
        </div>

        <ExportArea
          job={job}
          disabled={tool === 'audio' && !info.hasAudio}
          actionLabel={actionLabel(tool, targetMB)}
          onExport={exportNow}
          onStop={stop}
          sourceSize={file.size}
          onDismiss={() => setJob({ state: 'idle' })}
        />
      </section>
    </main>
  );
}

function actionLabel(tool: Tool, mb: number) {
  switch (tool) {
    case 'shrink':
      return `Shrink to ${mb} MB`;
    case 'trim':
      return 'Save this part';
    case 'gif':
      return 'Make GIF';
    case 'audio':
      return 'Save MP3';
  }
}

function ShrinkOptions(props: {
  targetMB: number;
  setTargetMB: (n: number) => void;
  sourceMB: number;
  resolution: Resolution;
  setResolution: (r: Resolution) => void;
  mute: boolean;
  setMute: (b: boolean) => void;
  hasAudio: boolean;
  plan: ReturnType<typeof planShrink>;
  info: SourceInfo;
}) {
  const { targetMB, setTargetMB, plan, info } = props;
  const max = targetMB > 50 ? 100 : 50;
  const shortNow = Math.min(info.width, info.height);
  const resOptions: { value: Resolution; label: string }[] = [
    { value: 'auto', label: 'Best fit' },
    ...([1080, 720, 480, 360] as const).filter((r) => r < shortNow).map((r) => ({ value: r as Resolution, label: `${r}p` })),
    { value: 'original', label: 'Original' },
  ];

  return (
    <div className="options">
      <div className="field">
        <p className="field-label" id="size-label">
          Size limit
        </p>
        <div className="presets" role="group" aria-labelledby="size-label">
          {targets.map((t) => (
            <button
              key={t.id}
              type="button"
              className="chip"
              aria-pressed={targetMB === t.mb}
              onClick={() => setTargetMB(t.mb)}
            >
              {t.label} <span>{t.mb} MB</span>
            </button>
          ))}
          <label className="chip chip-input">
            <span className="visually-hidden">Custom size in megabytes</span>
            <input
              type="number"
              min={1}
              max={2000}
              value={targetMB}
              onChange={(e) => {
                const n = Math.round(Number(e.target.value));
                if (n >= 1 && n <= 2000) setTargetMB(n);
              }}
            />
            MB
          </label>
        </div>
        <SizeRuler max={max} value={Math.min(targetMB, max)} original={props.sourceMB} onChange={setTargetMB} compact />
      </div>

      <Segmented label="Resolution" value={props.resolution} options={resOptions} onChange={props.setResolution} />
      {props.hasAudio && <Toggle label="Remove the sound" checked={props.mute} onChange={props.setMute} />}

      <Estimate
        label="You'll get"
        value={`${Math.min(info.width, info.height) === plan.shortSide ? 'Full' : `${plan.shortSide}p`} resolution at ${
          plan.videoKbps >= 1000 ? `${(plan.videoKbps / 1000).toFixed(1)} Mbps` : `${plan.videoKbps} kbps`
        }`}
      />
      {plan.alreadyFits && (
        <p className="explain">
          This part is already under {targetMB} MB. Shrinking still works, and helps if you want a smaller file or a format
          every phone plays.
        </p>
      )}
      {plan.tight && !plan.alreadyFits && (
        <p className="warn">
          That is a lot of video for {targetMB} MB, so it will look soft. Cutting it shorter gives each second more room.
        </p>
      )}
    </div>
  );
}

function ExportArea({
  job,
  disabled,
  actionLabel,
  onExport,
  onStop,
  onDismiss,
  sourceSize,
}: {
  job: Job;
  disabled: boolean;
  actionLabel: string;
  onExport: () => void;
  onStop: () => void;
  onDismiss: () => void;
  sourceSize: number;
}) {
  if (job.state === 'running') {
    const elapsed = (performance.now() - job.startedAt) / 1000;
    const left = job.progress > 0.04 ? (elapsed / job.progress) * (1 - job.progress) : null;
    return (
      <div className="export" aria-live="polite">
        <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress * 100)}>
          <span style={{ width: `${job.progress * 100}%` }} />
        </div>
        <div className="export-row">
          <p className="export-status">
            <strong>{Math.round(job.progress * 100)}%</strong>{' '}
            {job.progress < 0.01 ? 'Starting…' : left !== null ? `about ${formatDuration(left)} left` : 'working…'}
          </p>
          <button type="button" className="button button-quiet" onClick={onStop}>
            Stop
          </button>
        </div>
        <p className="fine">Keep this tab open. Everything is happening on your device.</p>
      </div>
    );
  }

  if (job.state === 'done') {
    return <ResultCard result={job.result} sourceSize={sourceSize} onDismiss={onDismiss} />;
  }

  return (
    <div className="export">
      {job.state === 'error' && (
        <p className="error-line" role="alert">
          {job.message} Try a lower resolution, a shorter part, or the Cut tool.
        </p>
      )}
      <button type="button" className="button button-primary button-wide" onClick={onExport} disabled={disabled}>
        {actionLabel}
      </button>
    </div>
  );
}

function ResultCard({
  result,
  sourceSize,
  onDismiss,
}: {
  result: Result;
  sourceSize: number;
  onDismiss: () => void;
}) {
  const saved = 1 - result.blob.size / sourceSize;
  const file = useMemo(() => new File([result.blob], result.name, { type: result.blob.type }), [result]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [result]);
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  return (
    <div className="result" aria-live="polite" ref={ref}>
      <div className="result-media">
        {result.tool === 'gif' ? (
          <img src={result.url} alt="The GIF you made" />
        ) : result.tool === 'audio' ? (
          <audio src={result.url} controls />
        ) : (
          <video src={result.url} controls playsInline />
        )}
      </div>
      <p className="result-size">
        <strong>{formatBytes(result.blob.size)}</strong>
        <span>
          {saved > 0.01
            ? `${Math.round(saved * 100)}% smaller than the original`
            : saved < -0.01
              ? `${Math.round(-saved * 100)}% larger than the original`
              : 'about the same size as the original'}
          , done in {formatDuration(result.seconds)}
        </span>
      </p>
      <div className="result-actions">
        <a className="button button-primary" href={result.url} download={result.name}>
          Download
        </a>
        {canShare && (
          <button
            type="button"
            className="button button-quiet"
            onClick={() => navigator.share({ files: [file], title: result.name }).catch(() => undefined)}
          >
            Share
          </button>
        )}
        <button type="button" className="link-button" onClick={onDismiss}>
          Change settings
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="field">
      <p className="field-label">{label}</p>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      {label}
    </label>
  );
}

function Estimate({ label, value }: { label: string; value: string }) {
  return (
    <p className="estimate">
      <span>{label}</span> {value}
    </p>
  );
}
