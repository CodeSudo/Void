import type { Personal } from '../library/usePersonal';
import { singleRelease } from './personalize';
import { Ic } from '../ui/icons';
import { decode, getImg } from '../domain/display';
import type { Player } from '../player/usePlayer';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { createCards } from './Cards';

const compact = (n: number) => new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(n);

interface Props {
  personal: Personal;
  selection: Selection;
  player: Player;
  row: TrackRow;
  back: () => void;
}
export function ArtistPage({ personal, selection, player, row, back }: Props) {
  const { artist, openArtist, isFollowing, toggleFollow, handleCardClick } = selection;
  const { playSong, playShuffled } = player;
  const { shelf, card } = createCards(handleCardClick);
  if (!artist) return null;
  const singles =
    artist.status === 'ready' ? artist.singles.map(singleRelease).filter((item) => item !== null) : [];

  return (
    <>
      <button className="back" onClick={back}>
        <Ic.back s={18} />
        Back
      </button>
      {artist.status === 'loading' && (
        <header className="artist-head" aria-busy="true">
          <div className="avatar-lg sk" />
          <div>
            <h1 className="h1">{decode(artist.name || 'Loading…')}</h1>
          </div>
        </header>
      )}
      {artist.status === 'error' && (
        <div className="notice" role="alert">
          <p>
            <b>We couldn’t load this artist.</b> Check your connection and try again.
          </p>
          <button
            className="btn"
            onClick={() => openArtist({ id: artist.id, name: artist.name, image: artist.image })}
          >
            Try again
          </button>
        </div>
      )}
      {artist.status === 'ready' && (
        <>
          <header className="artist-head">
            <img className="avatar-lg" src={getImg(artist.image)} alt="" />
            <div>
              <h1 className="h1">
                {decode(artist.name)}
                {artist.verified && <span className="tag inline">Verified</span>}
              </h1>
              {artist.followers > 0 && <p className="sub">{compact(artist.followers)} followers</p>}
              <div className="acts">
                <button
                  className="btn pri"
                  disabled={!artist.songs.length}
                  onClick={() => playSong(artist.songs, 0)}
                >
                  <Ic.play s={18} />
                  Play
                </button>
                <button className="btn" disabled={!artist.songs.length} onClick={() => playShuffled(artist.songs)}>
                  <Ic.shuffle s={18} />
                  Shuffle
                </button>
                <button
                  className={`btn${isFollowing(artist.id) ? ' on' : ''}`}
                  aria-pressed={isFollowing(artist.id)}
                  onClick={() => toggleFollow(artist)}
                >
                  {isFollowing(artist.id) ? (
                    <>
                      <Ic.check s={18} />
                      Following
                    </>
                  ) : (
                    <>
                      <Ic.plus s={18} />
                      Follow
                    </>
                  )}
                </button>
                <button
                  className="btn"
                  aria-pressed={personal.snoozed(artist)}
                  onClick={() => personal.toggleSnooze(artist)}
                >
                  {personal.snoozed(artist) ? 'Undo snooze' : 'Snooze for 30 days'}
                </button>
              </div>
            </div>
          </header>
          {artist.songs.length > 0 && (
            <section className="shelf">
              <h2>Popular</h2>
              <div className="rows">{artist.songs.slice(0, 10).map((s, i) => row(s, i, artist.songs))}</div>
            </section>
          )}
          {shelf('Albums', artist.albums, 'album')}
          {singles.length > 0 && (
            <section className="shelf">
              <h2>Singles</h2>
              <div className="scroller">
                {singles.map((item) => card(item, item.type === 'song' ? 'song' : 'album'))}
              </div>
            </section>
          )}
          {shelf('Fans also like', artist.similar.filter(personal.artistAllowed), 'artist')}
          {!artist.songs.length && !artist.albums.length && !singles.length && (
            <p className="empty">There’s nothing to show for this artist yet.</p>
          )}
        </>
      )}
    </>
  );
}
