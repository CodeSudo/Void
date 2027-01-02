import type { Personal } from '../library/usePersonal';
import { playlistKey } from '../library/folders';
import { noteKeys } from '../library/noteKeys';
import { VersionHistory } from '../library/VersionHistory';
import { PlaylistOptions } from '../library/PlaylistOptions';
import { useState, useMemo } from 'react';
import { indexPlaylist, playlistView, sortLabels, type Sort, type Entry } from '../library/playlistTools';
import { EditAppearance } from '../library/PlaylistAppearance';
import { DuplicateReview, RepairReview } from '../library/PlaylistReview';
import type { Playlist } from '../domain/music';
import { TrackList } from '../ui/TrackList';
import { Ic } from '../ui/icons';
import { getName, getDesc, getImg } from '../domain/display';
import { unavailable } from '../domain/tracks';
import type { Player } from '../player/usePlayer';
import type { AppProps } from '../app/types';
import type { CollectionActions } from '../library/useCollectionActions';
import type { Sharing } from '../library/useSharing';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { skeleton } from './Cards';

interface Props {
  personal: Personal;
  user: AppProps['user'];
  collection: CollectionActions;
  shares: Sharing;
  selection: Selection;
  player: Player;
  row: TrackRow;
  back: () => void;
}
export function DetailsPage({ personal, user, collection, shares, selection, player, row, back }: Props) {
  const { selectedItem, loading, custom, detailsSongs } = selection;
  const { playSong, playShuffled } = player;
  const { openNewPlaylist, savingPlaylist, removeFromPlaylist } = collection;
  const { saveShared } = shares;
  const [options, setOptions] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('saved');
  const [filter, setFilter] = useState('all');
  const [review, setReview] = useState<
    { list: Playlist } & (
      | { mode: 'edit' }
      | { mode: 'versions' }
      | { mode: 'duplicates'; rows: Entry[] }
      | { mode: 'repair'; index: number }
    )
  >();
  const close = () => setReview(undefined);
  const { failedTracks } = player;
  const entries = useMemo(() => (custom ? noteKeys(detailsSongs) : []), [custom, detailsSongs]);
  const rows = useMemo(() => indexPlaylist(detailsSongs), [detailsSongs]);
  const languages = useMemo(() => [...new Set(rows.map((row) => row.language).filter(Boolean))].sort(), [rows]);
  const duplicates = useMemo(() => rows.filter((row) => row.first !== undefined), [rows]);
  const issues = useMemo(() => playlistView(rows, '', 'saved', 'issues', failedTracks), [rows, failedTracks]);
  const matches = useMemo(
    () => playlistView(rows, query, sort, filter, failedTracks),
    [rows, query, sort, filter, failedTracks],
  );
  const ordered = useMemo(() => matches.map((row) => row.song), [matches]);
  const playable = useMemo(() => ordered.filter((song) => !unavailable(song)), [ordered]);
  const filtered = !!query.trim() || filter !== 'all';
  const reset = () => {
    setQuery('');
    setFilter('all');
  };
  const repair = (index: number) => {
    if (custom) setReview({ list: custom, mode: 'repair', index });
  };
  if (!selectedItem) return null;
  const isCustom = !!custom;
  const profile = custom || selectedItem;
  const editable = collection.canEdit && !savingPlaylist;

  return (
    <>
      <button className="back" onClick={back}>
        <Ic.back s={18} />
        Back
      </button>
      <div className="detail">
        <aside style={{ '--list-color': profile.color }}>
          <img src={getImg(profile.image || detailsSongs[0]?.image)} alt="" />
          <h1 className="h1">{getName(profile)}</h1>
          {profile.description && <p className="list-description">{profile.description}</p>}
          <p className="sub">
            {selectedItem.shared
              ? `Shared with you, ${detailsSongs.length} songs`
              : selectedItem.songs
                ? `${detailsSongs.length} songs`
                : getDesc(selectedItem)}
          </p>
          <div className="acts">
            <button
              className="btn pri"
              disabled={!playable.length}
              onClick={() => playSong(playable, 0, { order: 'sequential' })}
            >
              <Ic.play s={18} />
              {filtered ? 'Play matches' : 'Play'}
            </button>
            <button className="btn" disabled={!playable.length} onClick={() => playShuffled(playable)}>
              <Ic.shuffle s={18} />
              Shuffle
            </button>
            {selectedItem.type !== 'album' && !!playable.length && (
              <button
                className="btn smart-shuffle"
                title="Shuffle with suggestions in your queue"
                onClick={() => playShuffled(playable, true)}
              >
                <Ic.star s={17} />
                Smart Shuffle
              </button>
            )}
            {selectedItem.type === 'album' && !custom && (
              <button
                className="btn"
                disabled={collection.savingAlbum}
                aria-pressed={collection.hasAlbum(selectedItem)}
                onClick={() => collection.toggleAlbum(selectedItem)}
              >
                {collection.hasAlbum(selectedItem) ? (
                  <>
                    <Ic.check s={17} />
                    Saved album
                  </>
                ) : (
                  <>
                    <Ic.plus s={17} />
                    Save album
                  </>
                )}
              </button>
            )}
            {custom && (
              <button
                className="btn playlist-options"
                aria-label="Playlist options"
                title="Playlist options"
                aria-haspopup="dialog"
                onClick={() => setOptions(true)}
              >
                <Ic.more s={20} />
              </button>
            )}
            {selectedItem.mix && (
              <button
                className="btn"
                onClick={() => openNewPlaylist(detailsSongs, false, false, selectedItem.name)}
              >
                <Ic.plus s={18} />
                Save mix
              </button>
            )}
            {selectedItem.shared && (
              <button className="btn" disabled={!detailsSongs.length} onClick={saveShared}>
                <Ic.plus s={18} />
                Save to my library
              </button>
            )}
          </div>
        </aside>
        <div>
          {loading && !isCustom && !selectedItem.mix ? (
            skeleton(4)
          ) : selection.failed ? (
            <div role="alert" className="empty">
              <p>Couldn’t load these songs. Check your connection and try again.</p>
              <button className="btn" onClick={selection.retry}>
                Try again
              </button>
            </div>
          ) : detailsSongs.length ? (
            <>
              <div className="playlist-tools">
                <div className="library-filter">
                  <Ic.search s={18} />
                  <input
                    type="search"
                    aria-label={selectedItem.type === 'album' ? 'Search this album' : 'Search this playlist'}
                    placeholder="Song, artist or album"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                    }}
                  />
                </div>
                <select
                  aria-label="Sort songs"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as Sort);
                  }}
                >
                  {Object.entries(sortLabels).map(([id, label]) => (
                    <option value={id} key={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter songs"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                  }}
                >
                  <option value="all">All songs</option>
                  <option value="issues">Playback issues ({issues.length})</option>
                  {languages.map((lang) => (
                    <option key={lang} value={'lang:' + lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <div className="playlist-summary">
                {filtered && (
                  <span role="status" className="library-count">
                    {matches.length} of {rows.length} {rows.length === 1 ? 'song' : 'songs'}
                  </span>
                )}
                {filtered && (
                  <button className="link-btn" onClick={reset}>
                    Clear filters
                  </button>
                )}
                {custom && duplicates.length > 0 && (
                  <button
                    className="chip"
                    disabled={!editable}
                    onClick={() => setReview({ list: custom, mode: 'duplicates', rows: duplicates })}
                  >
                    Duplicates ({duplicates.length})
                  </button>
                )}
                {custom && issues.length > 0 && (
                  <button
                    className="chip"
                    aria-pressed={filter === 'issues'}
                    onClick={() => {
                      reset();
                      setFilter('issues');
                    }}
                  >
                    Playback issues ({issues.length})
                  </button>
                )}
              </div>
              {custom && !collection.canEdit && (
                <p className="hint">
                  Connect and finish syncing to edit details, clean duplicates or replace songs.
                </p>
              )}
              {filter === 'issues' && (
                <p className="hint">Songs with missing links or playback errors in this session.</p>
              )}
              {!matches.length && <p className="empty">No songs match these filters.</p>}
              <TrackList length={matches.length} label="Playlist songs" repairs={!!custom && filter === 'issues'}>
                {(i) => {
                  const { song, index } = matches[i];
                  const track = row(
                    song,
                    i,
                    ordered,
                    custom
                      ? {
                          playlistNote: { list: playlistKey(custom), entry: entries[index] },
                          remove: () => removeFromPlaylist(custom, song, index),
                          repair: editable ? () => repair(index) : undefined,
                        }
                      : {},
                  );
                  return custom && filter === 'issues' ? (
                    <div className="issue-row" key={index}>
                      {track}
                      <button className="link-btn" disabled={!editable} onClick={() => repair(index)}>
                        Find replacement
                      </button>
                    </div>
                  ) : (
                    track
                  );
                }}
              </TrackList>
            </>
          ) : (
            <p className="empty">
              {isCustom
                ? 'No songs here yet. Use the plus button on any song to add it to this playlist.'
                : 'No songs available.'}
            </p>
          )}
        </div>
      </div>
      {custom && options && (
        <PlaylistOptions
          personal={personal}
          list={custom}
          uid={user.uid}
          collection={collection}
          shares={shares}
          close={() => setOptions(false)}
          versions={() => setReview({ list: custom, mode: 'versions' })}
          edit={() => setReview({ list: custom, mode: 'edit' })}
        />
      )}
      {review?.mode === 'versions' && (
        <VersionHistory list={review.list} uid={user.uid} close={close} enabled={editable} />
      )}
      {review?.mode === 'edit' && <EditAppearance list={review.list} collection={collection} close={close} />}
      {review?.mode === 'duplicates' && (
        <DuplicateReview list={review.list} rows={review.rows} collection={collection} close={close} />
      )}
      {review?.mode === 'repair' && (
        <RepairReview list={review.list} index={review.index} collection={collection} close={close} />
      )}
    </>
  );
}
