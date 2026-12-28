import { credit, sameTrack } from './tracks.js';

// Device-wide preferences may be shared. Listening data is always per account.
export function readSetting(key, fallback = null, store) {
  try { return (store ?? globalThis.localStorage).getItem(key) ?? fallback; }
  catch { return fallback; }
}

export function writeSetting(key, value, store) {
  try {
    const storage = store ?? globalThis.localStorage;
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch { /* A full or disabled cache should not stop the player. */ }
}

export function readList(key, valid, store) {
  try {
    const data = JSON.parse(readSetting(key, '[]', store));
    return Array.isArray(data) ? data.filter(valid) : [];
  } catch { return []; }
}

export const historyKey = uid => 'void_history_' + uid;
export const recentKey = uid => 'void_searches_' + uid;
export const validSong = s => s?.id != null && typeof (s.name || s.title) === 'string';

export function mergeHistory(played, saved) {
  const songs = [];
  for (const song of [...played, ...(Array.isArray(saved) ? saved : [])]) {
    if (validSong(song) && !songs.some(item => sameTrack(item, song))) songs.push(song);
    if (songs.length === 15) break;
  }
  return songs;
}

export function rememberSearch(recent, value) {
  const term = value.trim();
  if (!term) return recent;
  return [term, ...recent.filter(q => q.toLowerCase() !== term.toLowerCase())].slice(0, 8);
}

// Preserve the order of the filtered list for Play all.
const fold = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&amp;/gi, '&').toLowerCase();
export function filterLibrary(items, query) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return items;
  return items.filter(item => {
    const matches = entry => {
      const label = fold([entry.name || entry.title, credit(entry)].join(' '));
      return terms.every(term => label.includes(term));
    };
    return matches(item) || item.songs?.some(matches);
  });
}

// Queues may deliberately contain the same song more than once.
export function withoutOccurrence(songs, index, expected) {
  if (!Array.isArray(songs) || !sameTrack(songs[index], expected)) return null;
  return songs.filter((_, i) => i !== index);
}
