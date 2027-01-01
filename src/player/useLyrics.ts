import { LyricsContext } from '../catalog/lyricIndex';
import { useEffect, useRef, useState, useContext } from 'react';
import { getName, getDesc } from '../domain/display';
import type { Track } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { fetchSyncedLyrics, type LyricsState } from './lrc';
import { API_BASE } from '../catalog/api';
// Optional fallback for lyrics if the browser blocks LRCLIB: the lyrics function in the same project as the home feed
const HOME_API = import.meta.env.VITE_HOME_API || '';
const LYRICS_PROXY = /\/home\/?$/.test(HOME_API) ? HOME_API.replace(/\/home\/?$/, '/lyrics') : '';

async function lookup(song: Track): Promise<LyricsState> {
  let found = null,
    failed = false;
  try {
    found = await fetchSyncedLyrics(
      { name: getName(song), artist: getDesc(song), duration: song.duration },
      { proxy: LYRICS_PROXY },
    );
  } catch {
    failed = true;
  }

  let out: LyricsState;
  if (found?.synced) out = { status: 'synced', lines: found.synced };
  else {
    let plain = found?.plain || '';
    if (!plain && (!song.source || song.source === 'saavn')) {
      try {
        const r = await fetch(`${API_BASE}/lyrics?id=${encodeURIComponent(song.id)}`).then((x) => x.json());
        plain = r?.data?.lyrics?.replace(/<br\s*\/?>/g, '\n') || '';
        failed = false;
      } catch {
        /* keep the earlier outcome */
      }
    }

    out = plain ? { status: 'plain', plain } : failed ? { status: 'error' } : { status: 'none' };
  }

  return out;
}

export function useLyrics(song: Track | null, visible: boolean) {
  const index = useContext(LyricsContext);
  const cache = useRef(new Map<string, LyricsState>());
  const [result, setResult] = useState<{ key: string; data: LyricsState } | null>(null);
  const [attempt, retry] = useState(0);
  const key = song ? trackKey(song) : '';
  useEffect(() => {
    if (!visible || !song) return;
    let active = true;
    const cached = cache.current.get(key);
    if (cached) {
      setResult({ key, data: cached });
      return;
    }
    setResult(null);
    lookup(song)
      .then((data) => {
        if (!active) return;
        if (data.status !== 'error') {
          index?.remember(song, data);
          cache.current.set(key, data);
          if (cache.current.size > 40) cache.current.delete(cache.current.keys().next().value!);
        }
        setResult({ key, data });
      })
      .catch(() => {
        if (active) setResult({ key, data: { status: 'error' } });
      });
    return () => {
      active = false;
    };
  }, [key, visible, attempt, song, index]);
  const data: LyricsState = result?.key === key ? result.data : { status: 'loading' };
  return { lyricsData: data, retryLyrics: () => retry((n) => n + 1) };
}
