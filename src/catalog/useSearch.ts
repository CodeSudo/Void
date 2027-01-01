import { useState, useRef, useEffect, useMemo } from 'react';
import { API_BASE, APIs } from './api';
import { searchSources, type Combined, type SearchSource } from './searchSources';
import { mixTitle, type MixFilters } from './mixFilters';
import { groupRecordings } from './versions';
import { readList, writeSetting, recentKey, rememberSearch } from '../library/library';

type Results = Partial<Combined> & { state?: 'loading' | 'ready' | 'error' };
export function useSearch(uid: string, onSearch: () => void, privateMode = false) {
  const defaultSource = APIs.youtube.apiBase ? 'all' : 'saavn';
  const [source, setSource] = useState<SearchSource>(defaultSource);
  const [filters, setFilters] = useState<MixFilters>();

  // Data
  const [searchQuery, setSearchQuery] = useState('');

  const [results, setResults] = useState<Results>({});
  const { albums: resAlbums = [], artists: resArtists = [], playlists: resPlaylists = [] } = results;
  const groups = useMemo(() => groupRecordings(results.songs || []), [results.songs]);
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

  const doSearch = async (value = searchQuery, provider = source, criteria?: MixFilters) => {
    const term = value.trim();
    searchRequest.current?.abort();
    setSource(provider);
    onSearch();
    setSearchQuery(term);
    setFilters(criteria);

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
      const data = await searchSources(
        provider,
        term,
        controller.signal,
        { APIs, API_BASE },
        criteria,
        (partial) => {
          if (searchRequest.current === controller)
            setResults((current) => (current.songs ? current : { ...partial, state: 'loading' }));
        },
      );
      if (searchRequest.current === controller) setResults({ ...data, state: 'ready' });
    } catch {
      if (searchRequest.current === controller) setResults({ state: 'error' });
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    source,
    filters,
    groups,
    sourceLabel: source === 'all' ? 'JioSaavn and YouTube' : APIs[source].name,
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
    findVersions: (term: string) => doSearch(term, defaultSource),
  };
}

export type Search = ReturnType<typeof useSearch>;
