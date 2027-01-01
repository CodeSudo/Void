import { catalogList } from './catalog';
import { type CatalogItem } from '../domain/music';
import type { Shelf } from './api';
import { useState, useRef, useEffect } from 'react';
import { API_BASE, fetchLaunch, fetchJson } from './api';
import { readList, writeSetting } from '../library/library';

import { LANGS } from './languages';
export { LANGS } from './languages';

export const SHELVES = [
  ['Top charts', 'charts', 'playlist', 'Top Charts'],
  ['New albums', 'newAlbums', 'album', 'New'],
  ['Artists to know', 'topArtists', 'artist', 'Top Artists'],
  ['Editors’ picks', 'editorial', 'playlist', 'Editors Pick'],
  ['Fresh hits', 'fresh', 'playlist', 'Fresh Hits'],
  ['Best of the 90s', 'nineties', 'playlist', '90s Bollywood'],
  ['New Hindi pop', 'hindiPop', 'album', 'New Hindi Pop'],
  ['Artist radio', 'radio', 'artist', 'Best'],
] as const;

export function useHomeFeed(online = true) {
  const pending = useRef<AbortController>();
  const [loading, setLoading] = useState(false);

  const [showLanguages, setShowLanguages] = useState(false);

  const [homeData, setHomeData] = useState<Record<(typeof SHELVES)[number][1] | 'trending', CatalogItem[]>>({
    trending: [],
    charts: [],
    newAlbums: [],
    editorial: [],
    radio: [],
    topArtists: [],
    fresh: [],
    nineties: [],
    hindiPop: [],
  });

  const [launch, setLaunch] = useState<Shelf[]>([]);
  const [launchErr, setLaunchErr] = useState('');
  const [launchBusy, setLaunchBusy] = useState(false);
  const [langs, setLangs] = useState(() => {
    const saved = readList(
      'void_langs',
      (item): item is string => typeof item === 'string' && LANGS.includes(item),
    );
    return saved.length ? saved : ['hindi', 'english'];
  });

  const fetchHome = async (ls = langs) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const { signal } = request;
    setLaunchBusy(true);
    setLoading(false);
    setLaunchErr('');
    const search = async (type: string, query: string) => {
      const data = await fetchJson(
        API_BASE + '/search/' + type + 's?query=' + encodeURIComponent(query) + '&limit=15',
        8000,
        signal,
      );
      return catalogList(data.data?.results);
    };
    if (!homeData.trending.length) {
      void search('song', 'Top 50').then((trending) => {
        if (!signal.aborted) setHomeData((old) => ({ ...old, trending }));
      });
    }

    const result = await fetchLaunch(ls, signal);
    if (signal.aborted) return;
    setLaunchBusy(false);
    setLaunch(result.sections);
    if (result.sections.length) return;
    setLaunchErr(result.error || 'The feed came back empty.');
    // Derive the fallback requests from the same list that controls display.
    // Only retry missing shelves. A late response cannot replace newer picks.
    const missing = SHELVES.filter(([, key]) => !homeData[key].length);
    if (!missing.length) return;
    setLoading(true);
    const rows = await Promise.all(
      missing.map(async ([, key, type, query]) => [key, await search(type, query)] as const),
    );
    if (signal.aborted) return;
    setHomeData((old) => ({ ...old, ...Object.fromEntries(rows) }));
    setLoading(false);
  };
  useEffect(() => {
    if (online) void fetchHome();
    return () => pending.current?.abort();
  }, [online]);
  const toggleLang = (l: string) => {
    const next = langs.includes(l) ? langs.filter((x) => x !== l) : [...langs, l];
    if (!next.length) return;
    setLangs(next);
    writeSetting('void_langs', JSON.stringify(next));
    fetchHome(next);
  };

  return {
    loading,
    homeData,
    showLanguages,
    setShowLanguages,
    launch,
    launchBusy,
    launchErr,
    langs,
    fetchHome,
    toggleLang,
  };
}
export type HomeFeed = ReturnType<typeof useHomeFeed>;
