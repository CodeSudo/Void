import { type Track, isRecord, isTrack } from '../domain/music';
import { credit, trackKey } from '../domain/tracks';
import { imageUrl, trimSong } from '../domain/userdata';
import { albumOf } from '../domain/metadata';
import { searchKey } from '../catalog/searchWords';

export const DAY = 86_400_000;
export const HISTORY_PAGE = 64;
const validDate = (at: unknown): at is number =>
  typeof at === 'number' && Number.isSafeInteger(at) && at > 0 && at <= 8_640_000_000_000_000;
const entrySize = (at: number, song: Track) => new TextEncoder().encode(JSON.stringify({ at, song })).length;
const MAX_BYTES = 12_000;
export type Listen = { id: string; page: string; at: number; song: Track };
export const historyDay = (at: number) => Math.floor(at / DAY);
export const dateValue = (at: number) => {
  const date = new Date(at);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};
export const cutoff = (now: number, days = 30) => {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days + 1).getTime();
};

// Each device writes to its own small pages. Field-level writes preserve other
// plays, including simultaneous starts of the same recording on another device.
export function historyWriter(id: () => string) {
  let day = -1,
    count = 0,
    page = '';
  return (track: Track, at: number): Listen => {
    if (!page || day !== historyDay(at) || count === HISTORY_PAGE) {
      day = historyDay(at);
      page = id();
      count = 0;
    }
    count++;
    const compact = trimSong(track);
    const art = imageUrl(track.image);
    const song: Track = {
      ...compact,
      image: art.length <= 1024 && !/^data:/i.test(art) ? art : '',
      downloadUrl: compact.downloadUrl
        .filter(({ url }) => !/^data:/i.test(url) && url.length <= 4096)
        .map(({ url, quality }) => (quality ? { url, quality: String(quality).slice(0, 64) } : { url })),
    };
    // Avoid a long credits list or redundant renditions permanently blocking sync.
    if (entrySize(at, song) > MAX_BYTES) {
      delete song.contributors;
      delete song.album;
      song.name = song.name.slice(0, 250);
      song.primaryArtists = compact.primaryArtists.slice(0, 250);
      song.artistId = compact.artistId.slice(0, 100);
      song.image = '';
      song.downloadUrl = song.downloadUrl?.slice(-1);
    }
    return { page, id: id(), at, song };
  };
}

export function historyPage(event: Listen) {
  const data = JSON.stringify({ at: event.at, song: event.song });
  if (new TextEncoder().encode(data).length > MAX_BYTES) throw Error('Track metadata too large.');
  return { day: historyDay(event.at), plays: { [event.id]: data } };
}

const keyPattern = /^[a-zA-Z0-9_-]{1,72}$/;
export function pagePlays(page: string, value: unknown): Listen[] {
  if (!keyPattern.test(page) || !isRecord(value) || !isRecord(value.plays)) return [];
  const result: Listen[] = [];
  for (const [id, raw] of Object.entries(value.plays)) {
    if (!keyPattern.test(id) || typeof raw !== 'string') continue;
    try {
      const { at, song } = JSON.parse(raw);
      if (validDate(at) && historyDay(at) === value.day && isTrack(song)) result.push({ id, page, at, song });
    } catch {
      /* A damaged entry must not hide its neighbors. */
    }
  }
  return result;
}
export function previousPlays(tracks: Track[]) {
  return tracks.map((song): Listen => ({
    id: 'old:' + trackKey(song),
    page: '',
    song,
    at: validDate(song.playedAt) ? song.playedAt : 0,
  }));
}
export function mergePlays(...groups: Listen[][]) {
  const seen = new Map<string, Listen>();
  for (const group of groups) for (const entry of group) seen.set(entry.id, entry);
  return [...seen.values()].sort((a, b) => b.at - a.at);
}
// The quick-start snapshot stores one track per recording and includes any
// pending start at the time of shutdown. Prefer the durable ID for that start.
export function offlinePlays(cache: Track[], pending: Listen[]) {
  const key = (e: Listen) => trackKey(e.song) + ':' + e.at;
  const queued = new Set(pending.map(key));
  return mergePlays(
    pending,
    previousPlays(cache).filter((e) => !queued.has(key(e))),
  );
}
export function distinctPlays(events: Listen[], limit = Infinity) {
  const seen = new Set<string>();
  const songs: Track[] = [];
  for (const { song, at } of events) {
    const k = trackKey(song);
    if (seen.has(k)) continue;
    seen.add(k);
    songs.push(at ? { ...song, playedAt: at } : song);
    if (songs.length === limit) break;
  }
  return songs;
}
export function filterPlays(plays: Listen[], query: string, from: string, to: string) {
  const words = searchKey(query).split(' ').filter(Boolean);
  return plays.filter(({ at, song }) => {
    if (from || to) {
      if (!at) return false;
      const date = dateValue(at);
      if ((from && date < from) || (to && date > to)) return false;
    }
    if (!words.length) return true;
    const key = searchKey([song.name, credit(song), albumOf(song)?.name, song.language, song.year].join(' '));
    return words.every((w) => key.includes(w));
  });
}
