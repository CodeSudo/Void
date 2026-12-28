import { useMemo } from 'react';
import { waveBars, playedBars } from './waveform';

// Waveform seek bar. The bars are drawn for looks; an invisible range input on top does the real work, so it can be
// dragged, tapped, and used with the keyboard and screen readers like any slider.
export default function Wave({
  id,
  progress,
  duration,
  onSeek,
  valueText,
  bars = 64,
}: {
  id?: string | number;
  progress: number;
  duration: number;
  onSeek(seconds: number): void;
  valueText: string;
  bars?: number;
}) {
  const heights = useMemo(() => waveBars(id, bars), [id, bars]);
  const played = playedBars(progress, duration, bars);
  return (
    <div className="wave">
      <div className="wave-bars" aria-hidden="true">
        {heights.map((h, i) => (
          <i key={i} className={i < played ? 'on' : ''} style={{ height: `${h * 100}%` }} />
        ))}
      </div>
      <input
        className="wave-input"
        type="range"
        aria-label="Seek"
        aria-valuetext={valueText}
        min="0"
        max={duration || 0}
        step="1"
        disabled={!duration}
        value={Math.min(progress, duration || 0)}
        onChange={(e) => onSeek(+e.target.value)}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </div>
  );
}
