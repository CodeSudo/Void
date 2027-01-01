import { type CatalogItem } from '../domain/music';
import type { Shelf } from './api';
import { useState, useRef, useEffect } from 'react';
import { API_BASE, fetchLaunch, fetchJson } from './api';
import { readList, writeSetting } from '../library/library';

export const LANGS = [
  'hindi',
  'english',
  'punjabi',
  'tamil',
  'telugu',
  'marathi',
  'gujarati',
  'bengali',
  'kannada',
  'malayalam',
  'bhojpuri',
  'haryanvi',
];

export const SHELVES = [
  ['Top charts', 'charts', 'playlist'],
  ['New albums', 'newAlbums', 'album'],
  ['Artists to know', 'topArtists', 'artist'],
  ['Editors’ picks', 'editorial', 'playlist'],
  ['Fresh hits', 'fresh', 'playlist'],
  ['Best of the 90s', 'nineties', 'playlist'],
  ['New Hindi pop', 'hindiPop', 'album'],
  ['Artist radio', 'radio', 'artist'],
] as const;

export function useHomeFeed(online = true) {
  const latestLaunch = useRef(0);
  const fallbackPending = useRef(false);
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

  const fetchHomeFallback = async () => {
    if (fallbackPending.current) return;
    fallbackPending.current = true;
    setLoading(true);
    try {
      const results = await Promise.all([
        fetchJson(`${API_BASE}/search/playlists?query=Top Charts&limit=15`),
        fetchJson(`${API_BASE}/search/albums?query=New&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Editors Pick&limit=15`),
        fetchJson(`${API_BASE}/search/artists?query=Best&limit=15`),
        fetchJson(`${API_BASE}/search/artists?query=Top Artists&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Fresh Hits&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=90s Bollywood&limit=15`),
        fetchJson(`${API_BASE}/search/albums?query=New Hindi Pop&limit=15`),
      ]);

      setHomeData((previous) => ({
        ...previous,
        charts: results[0]?.data?.results || [],
        newAlbums: results[1]?.data?.results || [],
        editorial: results[2]?.data?.results || [],
        radio: results[3]?.data?.results || [],
        topArtists: results[4]?.data?.results || [],
        fresh: results[5]?.data?.results || [],
        nineties: results[6]?.data?.results || [],
        hindiPop: results[7]?.data?.results || [],
      }));
    } catch (e) {
      console.error('Home Error', e);
    } finally {
      fallbackPending.current = false;
      setLoading(false);
    }
  };

  // JioSaavn home feed: use the live feed, fall back to the old search-based rows if it can't be reached
  const fetchHome = async (ls = langs) => {
    const request = ++latestLaunch.current;
    setLaunchBusy(true);
    setLaunchErr('');
    // One playable track list supplies the daily mixes. Only load the other
    // eight fallback rows when the main feed actually fails.
    if (!homeData.trending.length) {
      void fetchJson(`${API_BASE}/search/songs?query=Top 50&limit=15`)
        .then((result) => {
          if (request === latestLaunch.current)
            setHomeData((prev) => ({ ...prev, trending: result?.data?.results || [] }));
        })
        .catch(() => {});
    }
    try {
      const res = await fetchLaunch(ls);
      if (request !== latestLaunch.current) return;
      const sections = res.sections;
      if (sections.length) setLaunch(sections);
      else {
        setLaunch([]);
        if (!homeData.charts.length) void fetchHomeFallback();
        setLaunchErr(res?.error || 'The feed came back empty.');
      }
    } catch (e) {
      if (request !== latestLaunch.current) return;
      setLaunch([]);
      if (!homeData.charts.length) void fetchHomeFallback();
      setLaunchErr(String(e instanceof Error ? e.message : e));
    } finally {
      if (request === latestLaunch.current) setLaunchBusy(false);
    }
  };
  useEffect(() => {
    if (online) void fetchHome();
    return () => {
      latestLaunch.current++;
    };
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
