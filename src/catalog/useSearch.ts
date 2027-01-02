import { useState, useRef, useEffect, useMemo } from 'react';
import { API_BASE, APIs } from './api';
import { alternateSpelling, searchKey } from './searchWords';
import { correction, hintIndex, type Hint } from './suggestions';
import { searchSpellings, searchSources, type Combined } from './searchSources';
import { mixTitle, type MixFilters } from './mixFilters';
import { catalogGroups } from './versions';
import { readList, writeSetting, recentKey, rememberSearch } from '../library/library';

type Results = Partial<Combined> & { state?: 'loading' | 'ready' | 'error' };
export const categories = ['All', 'Songs', 'Artists', 'Albums', 'Playlists'] as const;
export function useSearch(uid: string, onSearch: () => void, privateMode = false, local: Hint[] = []) {
  const [category, setCategory] = useState<(typeof categories)[number]>('All');
  const [filters, setFilters] = useState<MixFilters>();

  const [searchQuery, setSearchQuery] = useState('');

  const [results, setResults] = useState<Results>({});
  const { albums: resAlbums = [], artists: resArtists = [], playlists: resPlaylists = [] } = results;
  const groups = useMemo(() => catalogGroups(results.songs || []), [results.songs]);
  const resSongs = useMemo(() => groups.map((group) => group[0]), [groups]);
  const searchRequest = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      searchRequest.current?.abort();
      searchRequest.current = null;
    },
    [],
  );

  const [searched, setSearched] = useState('');
  const [recent, setRecent] = useState(() =>
    privateMode
      ? []
      : readList(recentKey(uid), (term): term is string => typeof term === 'string' && !!term.trim()).slice(0, 8),
  );

  const hints = useMemo(
    () => [
      ...local,
      ...hintIndex({
        recent,
        people: results.artists,
        songs: results.songs,
        albums: results.albums,
        lists: results.playlists,
      }),
    ],
    [local, recent, results],
  );
  const suggestion = useMemo(
    () => (searched && !filters ? correction(searched, hints) : ''),
    [searched, filters, hints],
  );
  const searchRef = useRef<HTMLInputElement>(null);

  const saveRecent = (term: string) => setRecent((prev) => rememberSearch(prev, term));
  useEffect(() => {
    if (!privateMode) writeSetting(recentKey(uid), recent.length ? JSON.stringify(recent) : null);
  }, [recent, uid]);

  const changeSearch = (value: string) => {
    setSearchQuery(value);
    if (!value.trim()) {
      searchRequest.current?.abort();
      searchRequest.current = null;
      setSearched('');
      setFilters(undefined);
      setResults({});
    }
  };

  const doSearch = async (value = searchQuery, criteria?: MixFilters) => {
    const term = value.trim();
    searchRequest.current?.abort();
    onSearch();
    setSearchQuery(term);
    setFilters(criteria);
    setCategory('All');

    const description = criteria ? mixTitle(criteria, term) : term;
    if (!description) {
      changeSearch('');
      searchRef.current?.focus();
      return;
    }

    setSearched(description);
    if (!privateMode && !criteria) saveRecent(term);
    const controller = new AbortController();
    searchRequest.current = controller;
    setResults({ state: 'loading' });
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const key = searchKey(term);
      const alternate = criteria
        ? ''
        : alternateSpelling(term) || local.find((h) => h.key === key && alternateSpelling(h.title))?.title || '';
      const data = await searchSpellings(term, alternate, (query) =>
        searchSources(
          APIs.youtube.apiBase ? 'all' : 'saavn',
          query,
          controller.signal,
          { APIs, API_BASE },
          criteria,
          (partial) => {
            if (searchRequest.current === controller)
              setResults((current) => (current.songs ? current : { ...partial, state: 'loading' }));
          },
        ),
      );
      if (searchRequest.current === controller) setResults({ ...data, state: 'ready' });
    } catch {
      if (searchRequest.current === controller) setResults({ state: 'error' });
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    hints,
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
    searchRef,
    changeSearch,
    doSearch,
  };
}

export type Search = ReturnType<typeof useSearch>;
