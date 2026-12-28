import { isRecord, type Credits, type Track, type TrackIdentity } from './music';

// A catalog can return credits as strings, named objects or arrays.
function names(value: unknown): string {
  if (Array.isArray(value)) return value.map(names).filter(Boolean).join(', ');
  if (typeof value === 'string') return value.trim();
  if (!isRecord(value)) return '';
  return typeof value.name === 'string' ? value.name : typeof value.title === 'string' ? value.title : '';
}
export function credit(s?: Credits | null) {
  if (!s) return '';
  for (const value of [
    s.primaryArtists,
    isRecord(s.artists) && s.artists.primary,
    s.artists,
    s.artist,
    s.channelName,
    s.channel,
    s.author,
    s.uploader,
    s.subtitle,
  ]) {
    const name = names(value);
    if (name && !/^(?:youtube artist|unknown artist|\d{4})$/i.test(name)) return name;
  }
  return '';
}

export const preview = (song?: Track | null) => song?.source === 'itunes' || song?.source === 'qobuz';
export const unavailable = (song?: Track | null) => preview(song) && !song?.downloadUrl?.some((item) => item?.url);
export const trackKey = (song: TrackIdentity) => (song.source || 'saavn') + ':' + song.id;
export const sameTrack = (a?: TrackIdentity | null, b?: TrackIdentity | null) =>
  !!a && !!b && trackKey(a) === trackKey(b);

// Never use the length of the full recording for a preview.
export function playableTime(song?: Track | null) {
  const seconds = Number(preview(song) ? song?.previewDuration : song?.duration);
  return Number.isFinite(seconds) && seconds > 0 && !unavailable(song) ? seconds : 0;
}

// Track the current occurrence by index, including duplicate entries.
export function reorder<T>(queue: T[], index: number, from: number, to: number) {
  if (!queue[from] || !queue[to] || from === to) return { queue, index };
  const next = queue.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  if (index === from) index = to;
  else if (from < index && index <= to) index--;
  else if (to <= index && index < from) index++;
  return { queue: next, index };
}

// The same selection applies to a new track, preloading and an in-place quality change.
export function audioSource(song: Track, preference: string) {
  const options = Array.isArray(song?.downloadUrl) ? song.downloadUrl.filter((item) => item?.url) : [];
  const atQuality = (quality: string) => options.find((item) => item.quality === quality);
  const selected =
    preference === 'Premium' ? atQuality('lossless') || atQuality('320kbps') : atQuality(preference);
  return selected || options.at(-1);
}
