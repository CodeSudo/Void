import { sameTrack, unavailable, playableTime } from './tracks.js';
import { firstArtistName, trimSong, mergeStats } from './userdata.js';

export const calendarDay = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
const key = s => (s.source || 'saavn') + ':' + s.id;
const artist = song => firstArtistName(song).toLowerCase();

function unique(items) {
  const seen = new Set();
  return items.filter(item => {
    if (item?.id == null || unavailable(item) || seen.has(key(item))) return false;
    seen.add(key(item));
    return true;
  });
}

// A stable ordering for each listener and local day, independent of render frequency.
function rotate(items, seed) {
  let n = 17;
  for (const c of seed) n = Math.imul(n, 31) + c.charCodeAt(0) | 0;
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    const j = Math.floor((n / 4294967296) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function dailyMixes({ uid, day, liked, history, playlists, trending, followed }) {
  const saved = unique([...liked, ...playlists.flatMap(p => p.songs || [])]);
  const familiar = unique([...history, ...saved]);
  const known = new Set(familiar.map(key));
  const favorites = new Set([...familiar.map(artist), ...followed.map(a => String(a?.name || '').toLowerCase())].filter(Boolean));
  const fresh = unique(trending).filter(s => !known.has(key(s)));
  const mix = (items, label) => rotate(items, uid + day + label);
  const discoveries = [
    ...mix(fresh.filter(s => favorites.has(artist(s))), 'artists'),
    ...mix(fresh.filter(s => !favorites.has(artist(s))), 'explore'),
  ];
  const recent = new Set(history.map(key));
  const forgotten = saved.filter(s => !recent.has(key(s)));
  const blend = mix(familiar, 'favorites').slice(0, 16);
  discoveries.slice(0, 8).forEach((s, i) => blend.splice(i * 3 + 1, 0, s));
  const cards = [
    ['Daily mix', 'Your music and a few new picks', familiar.length ? blend : []],
    ['Rediscover', 'From your saved songs', mix(forgotten, 'revisit')],
    [favorites.size ? 'Fresh finds' : 'Today’s picks', 'Outside your recent rotation', discoveries],
  ];
  const chosen = new Set();
  return cards.flatMap(([name, description, list], i) => {
    const songs = list.slice(0, 24);
    const contents = songs.map(key).sort().join('|');
    if (!songs.length || chosen.has(contents)) return [];
    chosen.add(contents);
    return [{ id: 'daily-' + i, name, description, songs, image: songs[0].image, mix: true }];
  });
}

export const SYNC_LIMIT = 60;
export function sessionData(state, writer, device, updatedAt) {
  const { queue, qIndex, position, repeatMode, isShuffle, isPlaying } = state;
  if (!queue?.[qIndex]) return null;
  const start = Math.max(0, Math.min(qIndex - 10, queue.length - SYNC_LIMIT));
  return {
    writer, device, updatedAt,
    queue: queue.slice(start, start + SYNC_LIMIT).map(trimSong),
    qIndex: qIndex - start,
    position: Math.max(0, Math.floor(Number(position) || 0)),
    repeatMode: repeatMode || 'none', isShuffle: !!isShuffle, playing: !!isPlaying,
  };
}

export function readSession(data, writer) {
  if (!data || typeof data.writer !== 'string' || data.writer === writer || !Array.isArray(data.queue) || !Number.isInteger(data.qIndex)
    || !data.queue[data.qIndex] || data.queue.length > SYNC_LIMIT || !data.queue.every(s => s?.id && typeof s.name === 'string')) return null;
  const song = data.queue[data.qIndex];
  const duration = playableTime(song);
  const position = Number.isFinite(data.position) ? Math.max(0, data.position) : 0;
  return {
    ...data, song, position: duration && position >= duration - 2 ? 0 : position,
    playing: data.playing === true, isShuffle: data.isShuffle === true,
    repeatMode: ['none', 'all', 'one'].includes(data.repeatMode) ? data.repeatMode : 'none',
    device: typeof data.device === 'string' ? data.device : 'Other device',
  };
}

export function addYearPlay(previous, song, seconds, date, countPlay = true) {
  const year = date.getFullYear();
  const before = previous?.year === year ? previous : null;
  const month = date.getMonth();
  const months = Array.from({ length: 12 }, (_, i) => Number(before?.months?.[i]) || 0);
  months[month] += seconds;
  const item = { ...song, id: (song.source || 'saavn') + '_' + song.id };
  const totals = countPlay || !before
    ? mergeStats(before, item, seconds, date.getTime())
    : { ...before, seconds: before.seconds + seconds };
  return { ...totals, months, year };
}

export function countListen(state, song, seconds, date, flush = false) {
  if (!song) return null;
  if (!sameTrack(song, state.song) || state.started?.getFullYear() !== date.getFullYear()) {
    Object.assign(state, { song, started: date, seconds: 0, sent: 0 });
  }
  state.seconds += seconds;
  const threshold = Math.min(30, Math.ceil((playableTime(song) || 60) / 2));
  const amount = state.seconds - state.sent;
  if (!amount || state.seconds < threshold || (state.sent && !flush && amount < 60)) return null;
  const event = { song, seconds: amount, date: state.started, countPlay: !state.sent };
  state.sent = state.seconds;
  return event;
}

export function recapTitle(year, plays) {
  return plays ? 'Your ' + year + ' in music' : 'Start your ' + year + ' recap';
}
