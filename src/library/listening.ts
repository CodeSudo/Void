import { blend, explain, rediscover, type TasteLevel } from './picks';
import type { Listen } from './playHistory';
import { getMonth, addMonthPlay, type Month } from './recaps';
import type { FieldValue } from 'firebase/firestore';
import type { Stats } from '../domain/userdata';
import {
  isRecord,
  supportedQueue,
  type Track,
  type Artist,
  type Playlist,
  type PlaybackSnapshot,
} from '../domain/music';
import { trackKey as key, sameTrack, unavailable, playableTime } from '../domain/tracks';
import { firstArtistName, trimSong, mergeStats, statKey } from '../domain/userdata';

interface MixInput {
  events?: Listen[];
  now?: number;
  taste?: TasteLevel;
  uid: string;
  day: string;
  liked: Track[];
  history: Track[];
  playlists: Playlist[];
  trending: Track[];
  followed: Artist[];
}
export interface Year extends Stats {
  year: number;
  months: number[];
  details?: Record<string, Month>;
}
export function isYear(value: unknown): value is Year {
  return (
    isRecord(value) &&
    typeof value.year === 'number' &&
    typeof value.plays === 'number' &&
    typeof value.seconds === 'number' &&
    typeof value.since === 'number' &&
    isRecord(value.songs) &&
    isRecord(value.artists) &&
    Array.isArray(value.months) &&
    value.months.length === 12 &&
    value.months.every(Number.isFinite)
  );
}
export interface ListenCounter {
  song?: Track;
  started?: Date;
  seconds?: number;
  sent?: number;
}
export interface RemoteSession extends Omit<PlaybackSnapshot, 'volume' | 'isPlaying'> {
  device: string;
  song: Track;
  playing: boolean;
}

export const calendarDay = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');

const artist = (song: Track) => firstArtistName(song).toLowerCase();

function unique(items: Track[]) {
  const seen = new Set();
  return items.filter((item) => {
    if (item?.id == null || unavailable(item) || seen.has(key(item))) return false;
    seen.add(key(item));
    return true;
  });
}

// A stable ordering for each listener and local day, independent of render frequency.
export function rotate<T>(items: T[], seed: string) {
  let n = 17;
  for (const c of seed) n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0;
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    const j = Math.floor((n / 4294967296) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function dailyMixes({
  uid,
  day,
  liked,
  history,
  playlists,
  trending,
  followed,
  events,
  now = Date.now(),
  taste = 'balanced',
}: MixInput) {
  const saved = unique([...liked, ...playlists.flatMap((p) => p.songs || [])]);
  const familiar = unique([...history, ...saved]);
  const known = new Set(familiar.map(key));
  const favorites = new Set(
    [...familiar.map(artist), ...followed.map((a) => String(a?.name || '').toLowerCase())].filter(Boolean),
  );
  const fresh = unique(trending).filter((s) => !known.has(key(s)));
  const mix = (items: Track[], label: string) => rotate(items, uid + day + label);
  const discoveries = [
    ...mix(
      fresh.filter((s) => favorites.has(artist(s))),
      'artists',
    ),
    ...mix(
      fresh.filter((s) => !favorites.has(artist(s))),
      'explore',
    ),
  ];
  const recent = new Set(history.map(key));
  const forgotten = events
    ? rediscover(events, mix(saved, 'revisit'), now)
    : mix(
        saved.filter((s) => !recent.has(key(s))),
        'revisit',
      );
  const daily = blend(mix(familiar, 'favorites'), discoveries, taste, 24);
  const cards: [string, string, Track[]][] = [
    ['Daily mix', 'Your music and a few new picks', familiar.length ? daily : []],
    ['Rediscover', 'Outside your recent rotation', forgotten],
    [favorites.size ? 'Fresh finds' : 'Today’s picks', 'Outside your recent rotation', discoveries],
  ];
  const chosen = new Set();
  return cards.flatMap(([name, description, list], i) => {
    const songs = list.slice(0, 24).map((song) => {
      if (i === 1 && events) return song;
      const reason = known.has(key(song))
        ? recent.has(key(song))
          ? 'You’ve played this recording before.'
          : 'This song is saved in your library.'
        : favorites.has(artist(song))
          ? 'An artist you follow, save or listen to also appears on this track.'
          : 'This catalog pick adds variety to your rotation.';
      return explain(song, name, reason);
    });
    const contents = songs.map(key).sort().join('|');
    if (!songs.length || chosen.has(contents)) return [];
    chosen.add(contents);
    return [{ id: 'daily-' + i, name, description, songs, image: songs[0].image, mix: true }];
  });
}

export const SYNC_LIMIT = 60;
export function sessionData(state: PlaybackSnapshot, writer: string, device: string, updatedAt: FieldValue) {
  const { queue, qIndex, position, repeatMode, isShuffle, isPlaying } = state;
  if (!queue?.[qIndex]) return null;
  const start = Math.max(0, Math.min(qIndex - 10, queue.length - SYNC_LIMIT));
  return {
    writer,
    device,
    updatedAt,
    queue: queue.slice(start, start + SYNC_LIMIT).map(trimSong),
    qIndex: qIndex - start,
    position: Math.max(0, Math.floor(Number(position) || 0)),
    repeatMode: repeatMode || 'none',
    isShuffle: !!isShuffle,
    playing: !!isPlaying,
  };
}

export function readSession(data: unknown, writer: string): RemoteSession | null {
  if (
    !isRecord(data) ||
    typeof data.writer !== 'string' ||
    data.writer === writer ||
    !Array.isArray(data.queue) ||
    data.queue.length > SYNC_LIMIT
  )
    return null;
  const restored = supportedQueue(data.queue, data.qIndex);
  if (!restored?.retained) return null;
  const { queue, qIndex } = restored;
  const song = queue[qIndex];
  const duration = playableTime(song);
  const position =
    typeof data.position === 'number' && Number.isFinite(data.position) ? Math.max(0, data.position) : 0;
  return {
    queue,
    qIndex,
    song,
    position: duration && position >= duration - 2 ? 0 : position,
    playing: data.playing === true,
    isShuffle: data.isShuffle === true,
    repeatMode: data.repeatMode === 'one' || data.repeatMode === 'all' ? data.repeatMode : 'none',
    device: typeof data.device === 'string' ? data.device : 'Other device',
  };
}

export function addYearPlay(
  previous: Year | undefined,
  song: Track,
  seconds: number,
  date: Date,
  countPlay = true,
): Year {
  const year = date.getFullYear();
  const before = previous?.year === year ? previous : null;
  const month = date.getMonth();
  const months = Array.from({ length: 12 }, (_, i) => Number(before?.months?.[i]) || 0);
  months[month] += seconds;
  const item = { ...song, id: (song.source || 'saavn') + '_' + song.id };
  const totals =
    countPlay || !before
      ? mergeStats(before, item, seconds, date.getTime())
      : { ...before, seconds: before.seconds + seconds };
  const detail = addMonthPlay(getMonth(before ?? undefined, month), item, seconds, date, countPlay);
  if (countPlay) {
    const key = statKey(item.id);
    const id = String(song.id);
    if (id.length <= 128) {
      if (totals.songs[key]) totals.songs[key].recordingId = id;
      if (detail.songs[key]) detail.songs[key].recordingId = id;
    }
  }
  return { ...totals, months, year, details: { ...before?.details, [month]: detail } };
}

export function countListen(state: ListenCounter, song: Track | null, seconds: number, date: Date, flush = false) {
  if (!song) return null;
  if (!sameTrack(song, state.song) || state.started?.getFullYear() !== date.getFullYear()) {
    Object.assign(state, { song, started: date, seconds: 0, sent: 0 });
  }
  state.seconds = (state.seconds ?? 0) + seconds;
  const threshold = Math.min(30, Math.ceil((playableTime(song) || 60) / 2));
  const amount = state.seconds - (state.sent ?? 0);
  if (!amount || state.seconds < threshold || (state.sent && !flush && amount < 60)) return null;
  const event = { song, seconds: amount, date: state.started ?? date, countPlay: !state.sent };
  state.sent = state.seconds;
  return event;
}

export function recapTitle(year: number, plays?: number) {
  return plays ? 'Your ' + year + ' in music' : 'Start your ' + year + ' recap';
}
