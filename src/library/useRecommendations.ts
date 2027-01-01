import { useMemo, useEffect } from 'react';
import type { Playlist, Track } from '../domain/music';
import { usePreference } from './usePreference';
import {
  parseRecommendations,
  recommendationPolicy,
  toggleArtist,
  toggleExclusion,
  type ArtistRef,
  type Exclusion,
} from './recommendations';

export function useRecommendations(uid: string, lists: Playlist[], hidden: Track[]) {
  const [prefs, setPrefs] = usePreference('void_recommendations_' + uid, parseRecommendations);
  useEffect(() => {
    if (!prefs.artists.length) return;
    const until = Math.min(...prefs.artists.map((row) => row.until));
    function expire() {
      const now = Date.now();
      if (now >= until)
        setPrefs((current) => ({ ...current, artists: current.artists.filter((row) => row.until > now) }));
      else timer = setTimeout(expire, Math.min(until - now, 2_000_000_000));
    }
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      expire();
    }
    expire();
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [prefs.artists, setPrefs]);

  const policy = useMemo(() => recommendationPolicy(prefs, lists, hidden), [prefs, lists, hidden]);
  return {
    ...policy,
    prefs,
    toggleSnooze: (artist: ArtistRef) => setPrefs((prev) => toggleArtist(prev, artist)),
    toggleExcluded: (list: Exclusion) => setPrefs((prev) => toggleExclusion(prev, list)),
  };
}
