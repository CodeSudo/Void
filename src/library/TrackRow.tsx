import { SongButton, SelectSong } from '../actions/SongButton';
import { type Track } from '../domain/music';
import { Ic } from '../ui/icons';
import { getName, getDesc, getImg, formatTime } from '../domain/display';
import { sameTrack, unavailable, playableTime } from '../domain/tracks';
import type { Player } from '../player/usePlayer';
import type { CollectionActions } from './useCollectionActions';
import { trackNote } from '../catalog/labels';

export function createTrackRow(player: Player, collection: CollectionActions) {
  const { currentSong, isPlaying, playSong, playNext, togglePlay } = player;
  const { isLiked, toggleLike, setSongsToAdd, savingPlaylist } = collection;
  const row = (
    s: Track,
    i: number,
    list: Track[],
    o: {
      occurrence?: boolean;
      playlistNote?: import('./PlaylistNote').NoteTarget;
      label?: string;
      repair?: () => void;
      remove?: (song: Track, index: number) => void;
    } = {},
  ) => {
    const on =
      sameTrack(currentSong, s) && !player.playError && (!o.occurrence || player.queue[player.qIndex] === s);
    const blocked = unavailable(s);
    const seconds = playableTime(on ? currentSong : s);
    const byline = [getDesc(s), s.language, s.year].filter(Boolean).join(' · ');
    const info = [o.label, byline].filter(Boolean).join(' · ') || 'Song';
    const note = trackNote(s);
    const liked = isLiked(s);
    return (
      <div data-song key={`${s.id}-${i}`} className={`row${on ? ' on' : ''}`}>
        <SelectSong song={s} />
        <button
          className="row-main"
          disabled={blocked}
          title={info}
          aria-label={`${blocked ? 'Unavailable' : on && isPlaying ? 'Pause' : 'Play'} ${getName(s)}, ${info}`}
          onClick={() => (on ? togglePlay() : playSong(list, i))}
        >
          <span className="pbtn" aria-hidden="true">
            {on && isPlaying ? (
              <span className="eq">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <Ic.play s={14} />
            )}
          </span>
          <img src={getImg(s.image)} alt="" loading="lazy" />
          <span className="meta">
            <b>{getName(s)}</b>
            <small>
              {o.label && byline ? (
                <>
                  <span className="recording-label">{o.label}</span>
                  {byline}
                </>
              ) : (
                info
              )}
            </small>
            {note && (
              <span className="unavailable-tag">
                {note}
                {seconds ? ' · ' + formatTime(seconds) : ''}
              </span>
            )}
          </span>
        </button>
        <div className="row-acts">
          <button
            className={liked ? 'on' : ''}
            aria-label={liked ? 'Remove from liked songs' : 'Like'}
            onClick={() => toggleLike(s)}
          >
            <Ic.heart s={18} fill={liked} />
          </button>
          <button className="row-secondary" aria-label="Add to playlist" onClick={() => setSongsToAdd([s])}>
            <Ic.plus s={18} />
          </button>
          <button className="row-secondary" aria-label="Play next" disabled={blocked} onClick={() => playNext(s)}>
            <Ic.queue s={18} />
          </button>
          {o.remove && (
            <button
              className="row-secondary"
              aria-label="Remove from playlist"
              disabled={savingPlaylist}
              onClick={() => o.remove?.(s, i)}
            >
              <Ic.trash s={17} />
            </button>
          )}
          <SongButton
            song={s}
            playlistNote={o.playlistNote}
            repair={o.repair}
            remove={o.remove ? () => o.remove?.(s, i) : undefined}
          />
        </div>
        {!note && <span className="dur">{seconds ? formatTime(seconds) : '—'}</span>}
      </div>
    );
  };

  return row;
}
export type TrackRow = ReturnType<typeof createTrackRow>;
