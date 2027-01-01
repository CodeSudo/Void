import { Ic } from '../ui/icons';
import type { PlayerPanel } from './NowPlaying';

interface Props {
  panel: PlayerPanel;
  size: number;
  open(panel: PlayerPanel): void;
  close(): void;
}

export function PlayerTabs({ panel, size, open, close }: Props) {
  return (
    <div className="tabs">
      <div
        role="tablist"
        aria-label="Now playing panels"
        onKeyDown={(event) => {
          if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
          const key = event.key;
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
          event.preventDefault();
          const next =
            key === 'Home' ? 'queue' : key === 'End' ? 'lyrics' : panel === 'queue' ? 'lyrics' : 'queue';
          event.currentTarget.querySelector<HTMLButtonElement>('#tab-' + next)?.focus();
          open(next);
        }}
      >
        {(['queue', 'lyrics'] as const).map((id) => (
          <button
            key={id}
            type="button"
            id={'tab-' + id}
            role="tab"
            tabIndex={panel === id ? 0 : -1}
            aria-controls="player-panel"
            aria-selected={panel === id}
            className={panel === id ? 'on' : ''}
            onClick={() => open(id)}
          >
            {id === 'queue' ? 'Up next (' + size + ')' : 'Lyrics'}
          </button>
        ))}
      </div>
      {panel === 'lyrics' && (
        <button
          className="lyrics-expand"
          title="Fullscreen lyrics"
          aria-label="Fullscreen lyrics"
          onClick={() => open('full')}
        >
          <Ic.expand s={20} />
        </button>
      )}
      <button className="panel-x" aria-label="Close panel" onClick={close}>
        <Ic.x s={20} />
      </button>
    </div>
  );
}
