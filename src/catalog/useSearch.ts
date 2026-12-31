import { ProviderDisabled } from './providerClient';
import { useState, useRef, useEffect } from 'react';
import { API_BASE, APIs } from './api';
import { searchCatalog, type SearchResults } from './catalog';
import { readList, writeSetting, recentKey, rememberSearch } from '../library/library';
import type { Provider } from '../domain/music';

type Results = SearchResults & { state?: 'loading' | 'ready' | 'error' | 'disabled' };
export function useSearch(uid: string, onSearch: () => void, privateMode = false) {
  const [source, setSource] = useState<Provider>('saavn');

  // Data
  const [searchQuery, setSearchQuery] = useState('');

  const [results, setResults] = useState<Results>({});
  const {
    songs: resSongs = [],
    albums: resAlbums = [],
    artists: resArtists = [],
    playlists: resPlaylists = [],
  } = results;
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
      setResults({});
    }
  };

  const doSearch = async (value = searchQuery, provider = source) => {
    const term = value.trim();
    searchRequest.current?.abort();
    setSource(provider);
    onSearch();
    changeSearch(term);

    if (!term) {
      searchRef.current?.focus();
      return;
    }

    setSearched(term);
    if (!privateMode) saveRecent(term);
    const controller = new AbortController();
    searchRequest.current = controller;
    setResults({ state: 'loading' });
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const data = await searchCatalog(provider, term, controller.signal, { APIs, API_BASE });
      if (searchRequest.current === controller) setResults({ ...data, state: 'ready' });
    } catch (error) {
      if (searchRequest.current === controller)
        setResults({ state: error instanceof ProviderDisabled ? 'disabled' : 'error' });
    } finally {
      clearTimeout(timer);
    }
  };

  return {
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
    searchRef,
    changeSearch,
    doSearch,
  };
}

export type Search = ReturnType<typeof useSearch>;
