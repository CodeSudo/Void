import { isProvider } from '../domain/music';
import { APIs, MOODS } from './api';
import type { Search } from './useSearch';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { createCards } from './Cards';

interface Props {
  search: Search;
  selection: Selection;
  row: TrackRow;
}
export function SearchPage({ search, selection, row }: Props) {
  const { handleCardClick } = selection;
  const { shelf } = createCards(handleCardClick);
  const {
    source,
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
        {Object.entries(APIs).map(([k, a]) => (
          <button
            key={k}
            role="tab"
            aria-selected={source === k}
            className={`chip${source === k ? ' on' : ''}`}
            onClick={() => isProvider(k) && doSearch(searchQuery, k)}
          >
            {a.name}
          </button>
        ))}
      </div>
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
            : results.state === 'error' || results.state === 'disabled'
              ? 'Search failed on'
              : 'Results from'}{' '}
          {APIs[source].name} for “{searched}”
        </p>
      )}
      {results.state === 'loading' && (
        <div className="result-skeleton" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sk" />
          ))}
        </div>
      )}
      {results.state === 'disabled' && (
        <p className="notice" role="alert">
          {APIs[source].name} isn’t configured on this server. Choose another source.
        </p>
      )}
      {(results.state === 'error' || !!results.missing?.length) && (
        <div className="notice" role="alert">
          <p>
            {results.missing?.length
              ? `Couldn’t load ${results.missing.join(', ')}. Other results are still available.`
              : `Couldn’t reach ${APIs[source].name}. Try again or choose another source.`}
          </p>
          <button className="btn" onClick={() => doSearch(searched)}>
            Try again
          </button>
        </div>
      )}
      {resSongs.length > 0 && (
        <section className="shelf">
          <h2>Songs</h2>
          <div className="rows one">{resSongs.map((s, i) => row(s, i, resSongs))}</div>
        </section>
      )}
      {shelf('Albums', resAlbums, 'album')}
      {shelf('Artists', resArtists, 'artist')}
      {shelf('Playlists', resPlaylists, 'playlist')}
      {noResults && (
        <p className="empty" role="status">
          Nothing found for “{searched}” on {APIs[source].name}. Try another source or a different spelling.
        </p>
      )}
    </>
  );
}
