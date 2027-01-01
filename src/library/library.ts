import { isTrack, type CatalogItem, type Track } from '../domain/music';
import { credit, sameTrack } from '../domain/tracks';

// Device-wide preferences may be shared. Listening data is always per account.
export function readSetting(key: string, fallback: string | null = null, store?: Storage) {
  try {
    return (store ?? globalThis.localStorage).getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeSetting(key: string, value: string | null, store?: Storage) {
  try {
    const storage = store ?? globalThis.localStorage;
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    /* A full or disabled cache should not stop the player. */
  }
}

export function readList<T>(key: string, valid: (item: unknown) => item is T, store?: Storage): T[] {
  try {
    const data = JSON.parse(readSetting(key, '[]', store) ?? '[]');
    return Array.isArray(data) ? data.filter(valid) : [];
  } catch {
    return [];
  }
}

export const historyKey = (uid: string) => 'void_history_' + uid;
export const recentKey = (uid: string) => 'void_searches_' + uid;
export const validSong = isTrack;

export function mergeHistory(played: Track[], saved: unknown) {
  const songs: Track[] = [];
  for (const song of [...played, ...(Array.isArray(saved) ? saved : [])]) {
    if (validSong(song) && !songs.some((item) => sameTrack(item, song))) songs.push(song);
    if (songs.length === 15) break;
  }
  return songs;
}

export function rememberSearch(recent: string[], value: string) {
  const term = value.trim();
  if (!term) return recent;
  return [term, ...recent.filter((q) => q.toLowerCase() !== term.toLowerCase())].slice(0, 8);
}

// Preserve the order of the filtered list for Play all.
export const fold = (value: unknown) =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/gi, '&')
    .toLowerCase();
export function filterLibrary<T extends CatalogItem>(items: T[], query: string) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter((item) => {
    const matches = (entry: Track) => {
      const label = fold([entry.name || entry.title, credit(entry)].join(' '));
      return terms.every((term) => label.includes(term));
    };
    return matches(item) || item.songs?.some(matches);
  });
}

// Queues may deliberately contain the same song more than once.
export function withoutOccurrence(songs: Track[] | undefined, index: number, expected: Track) {
  if (!Array.isArray(songs)) return null;
  // The displayed list skips unsupported entries. Keep their raw positions intact on write.
  let visible = -1;
  const rawIndex = songs.findIndex((item) => isTrack(item) && ++visible === index);
  if (rawIndex < 0 || !sameTrack(songs[rawIndex], expected)) return null;
  return songs.filter((_, i) => i !== rawIndex);
}
