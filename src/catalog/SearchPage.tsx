import { providers } from '../domain/music';
import { trackKey, unavailable } from '../domain/tracks';
import { sourceName } from './labels';
import { recording } from './versions';
import { FilterBuilder } from './FilterBuilder';
import type { Player } from '../player/usePlayer';
import type { CollectionActions } from '../library/useCollectionActions';
import { APIs, MOODS } from './api';
import type { Search } from './useSearch';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { createCards } from './Cards';

interface Props {
  search: Search;
  player: Player;
  collection: CollectionActions;
  selection: Selection;
  row: TrackRow;
}
export function SearchPage({ search, selection, row, player, collection }: Props) {
  const { handleCardClick } = selection;
  const { shelf } = createCards(handleCardClick);
  const {
    source,
    filters,
    groups,
    sourceLabel,
    searchQuery,
    results,
    resSongs,
    resAlbums,
    resArtists,
    resPlaylists,
    searched,
    recent,
    setRecent,
    doSearch,
  } = search;
  const playable = resSongs.filter((song) => !unavailable(song));
  const sources = APIs.youtube.apiBase ? (['all', ...providers] as const) : (['saavn'] as const);
  const noResults =
    results.state === 'ready' &&
    !results.missing?.length &&
    !resSongs.length &&
    !resAlbums.length &&
    !resArtists.length &&
    !resPlaylists.length;

  return (
    <>
      <h1 className="h1">Search</h1>
      <div className="chips" role="tablist" aria-label="Music source">
        {sources.map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={source === k}
            className={`chip${source === k ? ' on' : ''}`}
            onClick={() => doSearch(searchQuery, k, filters)}
          >
            {k === 'all' ? 'All' : APIs[k].name}
          </button>
        ))}
      </div>
      <FilterBuilder key={searched} search={search} />
      {!searched && (
        <>
          {recent.length > 0 && (
            <section className="shelf">
              <div className="recent-head">
                <h2>Recent searches</h2>
                <button className="link-btn" onClick={() => setRecent([])} aria-label="Clear recent searches">
                  Clear all
                </button>
              </div>
              <div className="chips">
                {recent.map((r) => (
                  <button key={r} className="chip" onClick={() => doSearch(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="shelf">
            <h2>Browse by mood</h2>
            <div className="moods">
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  className="mood"
                  style={{ '--c': m.color }}
                  onClick={() => handleCardClick(m, 'mood')}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </section>
        </>
      )}
      {searched && (
        <p className="search-summary" role="status">
          {results.state === 'loading'
            ? 'Searching'
            : results.state === 'error'
              ? 'Search failed on'
              : 'Results from'}{' '}
          {sourceLabel} for “{searched}”
        </p>
      )}
      {results.state === 'loading' && !resSongs.length && (
        <div className="result-skeleton" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sk" />
          ))}
        </div>
      )}
      {(results.state === 'error' || !!results.missing?.length) && (
        <div className="notice" role="alert">
          <p>
            {results.missing?.length
              ? `Couldn’t load ${results.missing.join(', ')}. Other results are still available.`
              : `Couldn’t reach ${sourceLabel}. Try again or choose another source.`}
          </p>
          <button className="btn" onClick={() => doSearch(searchQuery, source, filters)}>
            Try again
          </button>
        </div>
      )}
      {resSongs.length > 0 && (
        <section className="shelf">
          <div className="mix-actions">
            <h2>{filters ? 'Your mix' : 'Songs'}</h2>
            {filters && playable.length > 0 && results.state === 'ready' && (
              <>
                <button className="btn pri" onClick={() => player.playSong(playable, 0)}>
                  Play mix · {playable.length}
                </button>
                <button
                  className="btn"
                  onClick={() => collection.openNewPlaylist(playable, false, false, searched.slice(0, 60))}
                >
                  Save playlist
                </button>
              </>
            )}
          </div>
          <div className="rows one search-recordings">
            {groups.map(([song, ...others], i) => {
              const version = recording(song.name).version;
              return (
                <div className="recording-group" key={trackKey(song)}>
                  {row(song, i, resSongs, {
                    label: [sourceName(song), others.length || version !== 'Original' ? version : '']
                      .filter(Boolean)
                      .join(' · '),
                  })}
                  {others.length > 0 && (
                    <details>
                      <summary>
                        {others.length} other {others.length === 1 ? 'version' : 'versions'}
                      </summary>
                      {others.map((other, j) =>
                        row(other, j, others, {
                          label: sourceName(other) + ' · ' + recording(other.name).version,
                        }),
                      )}
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {shelf('Albums', resAlbums, 'album')}
      {shelf('Artists', resArtists, 'artist')}
      {shelf('Playlists', resPlaylists, 'playlist')}
      {noResults && (
        <p className="empty" role="status">
          {filters ? (
            'No songs matched all filters. Try removing a credit, language or decade.'
          ) : (
            <>
              Nothing found for “{searched}” on {sourceLabel}. Try another source or a different spelling.
            </>
          )}
        </p>
      )}
    </>
  );
}
