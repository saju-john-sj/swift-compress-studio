import { useRef } from 'react';
import type { Clip } from '../lib/jobs';
import { formatTime } from '../lib/format';

type Props = {
  duration: number;
  clip: Clip;
  current: number;
  thumbs: (string | undefined)[];
  onClip: (clip: Clip) => void;
  onSeek: (t: number) => void;
};

const MIN_LENGTH = 0.2;

function tickStep(duration: number) {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((s) => duration / s <= 10) ?? 3600;
}

export function Timeline({ duration, clip, current, thumbs, onClip, onSeek }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<'start' | 'end' | 'seek' | null>(null);

  const pct = (t: number) => `${(t / duration) * 100}%`;
  const timeAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / r.width) * duration));
  };

  const move = (clientX: number) => {
    const t = timeAt(clientX);
    if (drag.current === 'start') {
      const start = Math.min(t, clip.end - MIN_LENGTH);
      onClip({ ...clip, start: Math.max(0, start) });
      onSeek(Math.max(0, start));
    } else if (drag.current === 'end') {
      const end = Math.max(t, clip.start + MIN_LENGTH);
      onClip({ ...clip, end: Math.min(duration, end) });
      onSeek(Math.min(duration, end));
    } else if (drag.current === 'seek') {
      onSeek(t);
    }
  };

  const nudge = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else return;
    e.preventDefault();
    if (which === 'start') {
      const start = Math.max(0, Math.min(clip.end - MIN_LENGTH, clip.start + delta));
      onClip({ ...clip, start });
      onSeek(start);
    } else {
      const end = Math.min(duration, Math.max(clip.start + MIN_LENGTH, clip.end + delta));
      onClip({ ...clip, end });
      onSeek(end);
    }
  };

  const step = tickStep(duration);
  const labels = [];
  for (let t = 0; t <= duration * 0.94; t += step) labels.push(t);

  return (
    <div className="timeline">
      <div className="timeline-scale" aria-hidden="true">
        {labels.map((t) => (
          <span key={t} style={{ left: pct(t) }}>
            {formatTime(t)}
          </span>
        ))}
      </div>
      <div
        className="timeline-track"
        ref={track}
        onPointerDown={(e) => {
          const target = e.target as HTMLElement;
          drag.current = target.dataset.handle === 'start' ? 'start' : target.dataset.handle === 'end' ? 'end' : 'seek';
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e) => drag.current && move(e.clientX)}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div className="filmstrip" aria-hidden="true">
          {thumbs.map((src, i) => (
            <span key={i} className="frame" style={src ? { backgroundImage: `url(${src})` } : undefined} />
          ))}
        </div>
        <span className="shade" style={{ left: 0, width: pct(clip.start) }} />
        <span className="shade" style={{ left: pct(clip.end), right: 0 }} />
        <span className="selection" style={{ left: pct(clip.start), width: pct(clip.end - clip.start) }} />
        <span className="playhead" style={{ left: pct(current) }} />
        <span
          className="handle handle-start"
          data-handle="start"
          style={{ left: pct(clip.start) }}
          role="slider"
          tabIndex={0}
          aria-label="Clip start"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(clip.start.toFixed(1))}
          aria-valuetext={formatTime(clip.start, true)}
          onKeyDown={nudge('start')}
        />
        <span
          className="handle handle-end"
          data-handle="end"
          style={{ left: pct(clip.end) }}
          role="slider"
          tabIndex={0}
          aria-label="Clip end"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(clip.end.toFixed(1))}
          aria-valuetext={formatTime(clip.end, true)}
          onKeyDown={nudge('end')}
        />
      </div>
    </div>
  );
}
