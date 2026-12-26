import { useCallback, useRef } from 'react';
import { targets } from '../lib/jobs';

type Props = {
  max: number;
  value?: number;
  original?: number;
  onChange?: (mb: number) => void;
  compact?: boolean;
};

/**
 * A ruler marked in megabytes. The yellow blade is the target size; the
 * familiar upload limits sit on it as fixed marks.
 */
export function SizeRuler({ max, value, original, onChange, compact }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const pct = (mb: number) => `${Math.min(100, (mb / max) * 100)}%`;

  const pick = useCallback(
    (clientX: number) => {
      const el = track.current;
      if (!el || !onChange) return;
      const r = el.getBoundingClientRect();
      const mb = ((clientX - r.left) / r.width) * max;
      onChange(Math.round(Math.max(1, Math.min(max, mb))));
    },
    [max, onChange],
  );

  const ticks = [];
  for (let mb = 0; mb <= max; mb += 1) {
    const kind = mb % 10 === 0 ? 'major' : mb % 5 === 0 ? 'mid' : 'minor';
    if (max > 60 && kind === 'minor') continue;
    ticks.push(
      <span key={mb} className={`tick tick-${kind}`} style={{ left: pct(mb) }}>
        {kind === 'major' && <span className="tick-label">{mb}</span>}
      </span>,
    );
  }

  return (
    <div className={`ruler${compact ? ' ruler-compact' : ''}${onChange ? ' ruler-live' : ''}`}>
      <div
        className="ruler-track"
        ref={track}
        onPointerDown={(e) => {
          if (!onChange) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e.clientX);
        }}
        onPointerMove={(e) => {
          if (onChange && e.currentTarget.hasPointerCapture(e.pointerId)) pick(e.clientX);
        }}
      >
        {ticks}
        {targets.map((t) => (
          <span key={t.id} className="ruler-mark" style={{ left: pct(t.mb) }}>
            <span>{t.label}</span>
          </span>
        ))}
        {original !== undefined && (
          <span className={`ruler-original${original > max ? ' is-off' : ''}`} style={{ left: pct(original) }}>
            {(original > max || value === undefined || Math.abs(original - value) > max * 0.12) && (
              <span>{original > max ? `Original ${Math.round(original)} MB, off the scale` : 'Original'}</span>
            )}
          </span>
        )}
        {value !== undefined && (
          <span
            className="ruler-blade"
            style={{ left: pct(value) }}
            role={onChange ? 'slider' : undefined}
            tabIndex={onChange ? 0 : undefined}
            aria-label="Target size in megabytes"
            aria-valuemin={1}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={`${value} MB`}
            onKeyDown={(e) => {
              if (!onChange) return;
              const step = e.shiftKey ? 5 : 1;
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(max, value + step));
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, value - step));
              else return;
              e.preventDefault();
            }}
          >
            <span className="blade-value">{value} MB</span>
          </span>
        )}
      </div>
    </div>
  );
}
