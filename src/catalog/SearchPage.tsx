import DiscoverWeekly from './DiscoverWeekly';
import LyricFinder from './LyricFinder';
import { Ic } from '../ui/icons';
import { useState, type ComponentProps } from 'react';
import { MoodArt } from './MoodArt';
import { trackKey, unavailable } from '../domain/tracks';
import { recording } from './versions';
import { FilterBuilder } from './FilterBuilder';
import type { Player } from '../player/usePlayer';
import type { CollectionActions } from '../library/useCollectionActions';
import { MOODS } from './api';
import { categories, type Search } from './useSearch';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { createCards } from './Cards';

interface Props {
  search: Search;
  player: Player;
  collection: CollectionActions;
  selection: Selection;
  row: TrackRow;
  weekly: Omit<ComponentProps<typeof DiscoverWeekly>, 'selection'>;
}
export function SearchPage({ search, selection, row, player, collection, weekly }: Props) {
  const [lyrics, setLyrics] = useState(false);
  const { handleCardClick } = selection;
  const { shelf } = createCards(handleCardClick);
  const {
    category,
    setCategory,
    suggestion,
    filters,
    groups,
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
  const show = (label: string) => category === 'All' || category === label;
  const noResults =
    results.state === 'ready' &&
    !(show('Songs') && resSongs.length) &&
    !(show('Albums') && resAlbums.length) &&
    !(show('Artists') && resArtists.length) &&
    !(show('Playlists') && resPlaylists.length);

  return (
    <>
      <div className="catalog-search">
        <h1 className="h1">Search</h1>
        <FilterBuilder key={searched} search={search} />
      </div>
      {lyrics && (
        <LyricFinder initial={searchQuery} close={() => setLyrics(false)} search={(term) => void doSearch(term)} />
      )}
      {!searched && (
        <>
          <div className="search-shortcuts">
            <DiscoverWeekly {...weekly} selection={selection} />
            <button className="find-lyrics" onClick={() => setLyrics(true)}>
              <span className="lyrics-art">
                <Ic.mic s={28} />
              </span>
              <span>
                <b>Find by lyrics</b>
                <small>Start with a line you know</small>
              </span>
              <Ic.back s={21} />
            </button>
          </div>
          {recent.length > 0 && (
            <section className="shelf">
              <div className="recent-head">
                <h2>Recent searches</h2>
                <button className="link-btn" onClick={() => setRecent([])} aria-label="Clear recent searches">
                  Clear all
                </button>
              </div>
              <div className="chips recent-terms">
                {recent.map((r) => (
                  <button key={r} className="chip" onClick={() => doSearch(r)}>
                    <span>{r}</span>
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
                  <span>{m.name}</span>
                  <MoodArt id={m.id} />
                </button>
              ))}
            </div>
          </section>
        </>
      )}
      {searched && (
        <div className="search-overview">
          <p className="search-summary" role="status">
            {results.state === 'loading'
              ? 'Searching for'
              : results.state === 'error'
                ? 'Couldn’t search for'
                : 'Results for'}{' '}
            “{searched}”
          </p>
          {!filters && (
            <button className="link-btn lyric-again" onClick={() => setLyrics(true)}>
              <Ic.mic s={17} /> Find by lyrics
            </button>
          )}
        </div>
      )}
      {!!searched && !filters && (
        <>
          <div className="search-categories" role="group" aria-label="Search categories">
            {categories.map((name) => (
              <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}>
                {name}
              </button>
            ))}
          </div>
          {suggestion && results.state !== 'loading' && (
            <p className="spelling">
              Did you mean{' '}
              <button className="link-btn" onClick={() => doSearch(suggestion)}>
                {suggestion}
              </button>
              ?
            </p>
          )}
        </>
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
              ? 'Some results couldn’t load.'
              : 'Search is unavailable. Check your connection and try again.'}
          </p>
          <button className="btn" onClick={() => doSearch(searchQuery, filters)}>
            Try again
          </button>
        </div>
      )}
      {show('Songs') && resSongs.length > 0 && (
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
                    label: others.length || version !== 'Original' ? version : undefined,
                  })}
                  {others.length > 0 && (
                    <details>
                      <summary>
                        {others.length} other {others.length === 1 ? 'version' : 'versions'}
                      </summary>
                      {others.map((other, j) =>
                        row(other, j, others, {
                          label: recording(other.name).version,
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
      {show('Albums') && shelf('Albums', resAlbums, 'album')}
      {show('Artists') && shelf('Artists', resArtists, 'artist')}
      {show('Playlists') && shelf('Playlists', resPlaylists, 'playlist')}
      {noResults && !(category === 'All' && results.missing?.length) && (
        <p className="empty" role="status">
          {category !== 'All' ? (
            <>
              No matching {category.toLowerCase()}.{' '}
              <button className="link-btn" onClick={() => setCategory('All')}>
                See all results
              </button>
            </>
          ) : filters ? (
            'No matching songs here. Try removing a credit, language or decade.'
          ) : (
            <>Nothing found for “{searched}”. Try a different spelling or artist.</>
          )}
        </p>
      )}
    </>
  );
}
