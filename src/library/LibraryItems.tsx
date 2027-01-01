import { getDesc } from '../domain/display';
import { PlaylistCover } from './PlaylistAppearance';
import { FolderBar, useFolders } from './FolderBar';
import { playlistKey } from './folders';
import type { Personal } from './usePersonal';
import { trackKey } from '../domain/tracks';
import type { Track, CatalogItem, Artwork } from '../domain/music';
import { useMemo, useRef } from 'react';
import { Ic } from '../ui/icons';
import { filterLibrary } from './library';
import { unavailable } from '../domain/tracks';

const labels = {
  playlists: 'Find a playlist, song or artist',
  albums: 'Find an album or artist',
  artists: 'Find an artist',
  liked: 'Find a liked song or artist',
  recent: 'Find a recent song or artist',
};

export default function LibraryItems({
  tab,
  items,
  query,
  onQuery,
  row,
  image,
  name,
  open,
  create,
  play,
  shuffle,
  personal,
  removeAlbum,
  savingAlbum,
  online,
}: {
  removeAlbum(album: Track): void;
  savingAlbum: boolean;
  online: boolean;
  personal: Personal;
  tab: keyof typeof labels;
  items: CatalogItem[];
  query: string;
  onQuery(value: string): void;
  row(song: Track, index: number, list: Track[]): React.ReactNode;
  image(art?: Artwork): string;
  name(item: Track): string;
  open(item: CatalogItem, type: string): void;
  create(): void;
  play(list: Track[], i: number): void;
  shuffle(list: Track[], smart?: boolean): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const folder = useFolders(items, personal, tab === 'playlists');
  const { shown } = folder;
  const matches = useMemo(() => filterLibrary(shown, query), [shown, query]);
  const tracks = tab === 'liked' || tab === 'recent';
  const playable = useMemo(() => (tracks ? matches.filter((song) => !unavailable(song)) : []), [matches, tracks]);
  const filtered = !!query.trim();
  const countLabel = tracks ? 'songs' : tab;
  const clear = () => {
    onQuery('');
    input.current?.focus();
  };

  return (
    <>
      {tab === 'playlists' && <FolderBar model={folder} personal={personal} count={items.length} />}
      <div className="library-tools">
        <div className="library-filter">
          <Ic.search s={19} />
          <input
            ref={input}
            type="text"
            role="searchbox"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={labels[tab]}
            aria-label={labels[tab]}
            onKeyDown={(e) => {
              if (e.key === 'Escape') clear();
            }}
          />
          {query && (
            <button aria-label="Clear library filter" onClick={clear}>
              <Ic.x s={18} />
            </button>
          )}
        </div>
        <span className="library-count" role="status">
          {filtered ? matches.length + ' of ' : ''}
          {shown.length} {shown.length === 1 ? countLabel.slice(0, -1) : countLabel}
        </span>
        {tracks && items.length > 0 && (
          <div className="acts">
            <button className="btn pri" disabled={!playable.length} onClick={() => play(playable, 0)}>
              <Ic.play s={18} />
              {filtered ? 'Play matches' : 'Play all'}
            </button>
            <button className="btn" disabled={!playable.length} onClick={() => shuffle(playable)}>
              <Ic.shuffle s={18} />
              Shuffle
            </button>
            {tab === 'liked' && (
              <button
                className="btn smart-shuffle"
                title="Shuffle with suggestions in your queue"
                disabled={!playable.length}
                onClick={() => shuffle(playable, true)}
              >
                <Ic.star s={17} />
                Smart Shuffle
              </button>
            )}
          </div>
        )}
      </div>
      {filtered && !matches.length ? (
        <p className="empty">
          No matches in this section.{' '}
          <button className="link-btn" onClick={clear}>
            Clear filter
          </button>
        </p>
      ) : tab === 'playlists' ? (
        <div className="grid lib">
          {!filtered && !folder.active && (
            <button className="card new" onClick={create}>
              <span className="cover">
                <Ic.plus s={30} />
              </span>
              <b>New playlist</b>
            </button>
          )}
          {matches.map((pl) => (
            <div className="playlist-card" key={playlistKey(pl)}>
              <button className="card" onClick={() => open(pl, 'playlist_custom')}>
                <PlaylistCover list={pl} />
                <b>{pl.name}</b>
                <small>
                  {'groupId' in pl && 'Collaborative · '}
                  {pl.songs?.length || 0} {pl.songs?.length === 1 ? 'song' : 'songs'}
                </small>
              </button>
              <button
                className="pin-list"
                aria-label={(personal.pinnedLists.includes(String(pl.id)) ? 'Unpin ' : 'Pin ') + pl.name}
                aria-pressed={personal.pinnedLists.includes(String(pl.id))}
                onClick={() => personal.toggleList(String(pl.id))}
              >
                <Ic.pin s={16} />
              </button>
              {folder.assignment(pl)}
            </div>
          ))}
        </div>
      ) : tab === 'albums' ? (
        matches.length ? (
          <>
            {!online && <p className="hint">Connect to open album tracks.</p>}
            <div className="grid lib">
              {matches.map((album) => (
                <div className="playlist-card" key={album.id}>
                  <button className="card" disabled={!online} onClick={() => open(album, 'album')}>
                    <span className="cover">
                      <img src={image(album.image)} alt="" loading="lazy" />
                    </span>
                    <b>{name(album)}</b>
                    <small>{[getDesc(album), album.year].filter(Boolean).join(' · ') || 'Album'}</small>
                  </button>
                  <button
                    className="pin-list"
                    aria-label={'Remove ' + name(album) + ' from saved albums'}
                    disabled={savingAlbum}
                    onClick={() => removeAlbum(album)}
                  >
                    <Ic.check s={17} />
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="empty">Open an album and choose Save album to keep it here.</p>
        )
      ) : tab === 'artists' ? (
        matches.length ? (
          <div className="grid lib">
            {matches.map((a) => (
              <button key={a.id} className="card artist" onClick={() => open(a, 'artist')}>
                <span className="cover round">
                  <img src={image(a.image)} alt="" loading="lazy" />
                </span>
                <b>{name(a)}</b>
                <small>Artist</small>
              </button>
            ))}
          </div>
        ) : (
          <p className="empty">Open an artist and tap Follow to save them here.</p>
        )
      ) : matches.length ? (
        <div className="rows one">
          {matches.map((song, i) =>
            tab !== 'recent' ? (
              row(song, i, matches)
            ) : (
              <div className="recent-entry" key={trackKey(song)}>
                <small>
                  {song.playedAt && Number.isFinite(song.playedAt)
                    ? new Date(song.playedAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Earlier'}
                </small>
                {row(song, i, matches)}
              </div>
            ),
          )}
        </div>
      ) : (
        <p className="empty">
          {tab === 'recent' ? 'Your last 15 songs will appear here.' : 'Tap the heart on a song to save it here.'}
        </p>
      )}
    </>
  );
}
