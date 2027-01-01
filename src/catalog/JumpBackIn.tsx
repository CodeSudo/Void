import type { Track } from '../domain/music';
import type { Player } from '../player/usePlayer';
import { getImg, getName, getDesc } from '../domain/display';
import { trackKey } from '../domain/tracks';
import { SongButton } from '../actions/SongButton';
import { Ic } from '../ui/icons';
import { subtitle } from './labels';

export function JumpBackIn({ songs, play, all }: { songs: Track[]; play: Player['playSong']; all(): void }) {
  const first = songs[0];
  if (!first) return null;
  const rest = songs.slice(1, 4);
  return (
    <section className={'jump-back' + (rest.length ? ' has-recent' : '')} aria-label="Jump back in">
      <div className="feat return-feature" data-song>
        <div className="feature-copy">
          <span className="kicker">
            <Ic.disc s={17} />
            Jump back in
          </span>
          <h2 title={getName(first)}>{getName(first)}</h2>
          <p>{getDesc(first)}</p>
        </div>
        <div className="sleeve" aria-hidden="true">
          <img src={getImg(first.image)} alt="" />
        </div>
        <div className="acts">
          <button className="btn pri" aria-label={'Play ' + getName(first)} onClick={() => play(songs, 0)}>
            <Ic.play s={16} />
            Play again
          </button>
          <SongButton song={first} />
        </div>
      </div>
      {!!rest.length && (
        <div className="recent-side">
          <div className="home-section-title">
            <h2>Recently played</h2>
            <button className="link-btn" onClick={all}>
              All recent
            </button>
          </div>
          <div className="quick">
            {rest.map((song, i) => (
              <div className="recent-tile" data-song key={trackKey(song)}>
                <button className="tile" onClick={() => play(songs, i + 1)} aria-label={'Play ' + getName(song)}>
                  <img src={getImg(song.image)} alt="" />
                  <span className="t">
                    <b>{getName(song)}</b>
                    <small>{subtitle(song)}</small>
                  </span>
                </button>
                <SongButton song={song} />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
