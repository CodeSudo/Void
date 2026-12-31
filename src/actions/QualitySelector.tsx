import { QUALITIES, audioSource } from '../domain/quality';
import type { Track } from '../domain/music';
import type { Player } from '../player/usePlayer';
import { Ic } from '../ui/icons';

export function QualitySelector({ player, song }: { player: Player; song: Track }) {
  return (
    <>
      <p className="sub">
        Applies to supported tracks on this device. Auto follows connection and data saver hints.
      </p>
      {QUALITIES.map(([key, label]) => {
        const source = audioSource(song, key);
        const available = ['Premium', 'Auto'].includes(key) || source?.quality === key;
        return (
          <button
            key={key}
            disabled={!available}
            className="song-action"
            aria-pressed={player.quality === key}
            onClick={() => player.handleQualityChange(key)}
          >
            {player.quality === key ? <Ic.check s={18} /> : <Ic.volume s={18} />}
            {label}
            <small>{available ? source?.quality : key + ' unavailable'}</small>
          </button>
        );
      })}
    </>
  );
}
