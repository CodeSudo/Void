import type { Resource, Track } from './music';

export const QUALITIES = [
  ['Auto', 'Auto'],
  ['48kbps', 'Data Saver'],
  ['96kbps', 'Low'],
  ['160kbps', 'Normal'],
  ['320kbps', 'High'],
  ['Premium', 'Best available'],
];
export type Connection = { effectiveType?: string; saveData?: boolean };
export function network() {
  return (globalThis.navigator as (Navigator & { connection?: Connection & EventTarget }) | undefined)?.connection;
}

export function preferredQuality(preference: string, info?: Connection) {
  if (preference !== 'Auto') return preference;
  if (info?.saveData || info?.effectiveType?.includes('2g')) return '48kbps';
  if (info?.effectiveType === '3g') return '96kbps';
  return info?.effectiveType === '4g' ? '320kbps' : '160kbps';
}
function rate(item: Resource) {
  const quality = String(item.quality ?? '').toLowerCase();
  if (quality === 'lossless') return Infinity;
  return Number(/^(\d+)\s*kbps$/.exec(quality)?.[1]) || 0;
}

export function audioSource(song: Track, preference: string, info = network()) {
  const options = Array.isArray(song?.downloadUrl) ? song.downloadUrl.filter((item) => item?.url) : [];
  if (song.source && song.source !== 'saavn') return undefined;
  const desired = preferredQuality(preference, info);
  const exact = options.find((item) => item.quality === desired);
  if (exact) return exact;
  const ranked = options.filter(rate).sort((a, b) => rate(a) - rate(b));
  if (!ranked.length) return options.at(-1);
  // Avoid upgrading a data saver request to the highest bitrate.
  const limit = rate({ quality: desired, url: '' });
  if (limit) return ranked.filter((item) => rate(item) <= limit).at(-1) ?? ranked[0];
  return ranked.at(-1);
}

// Retry only a different, lower bitrate of this same recording. Never raise
// a data-saver preference or change the user's saved quality for future songs.
export function lowerSource(song: Track, failedUrl: string | null) {
  if (!failedUrl || song.source === 'youtube') return;
  const options = song.downloadUrl?.filter((item) => item?.url && rate(item)) ?? [];
  const failed = options.find((item) => item.url === failedUrl);
  if (!failed) return;
  return options
    .filter((item) => item.url !== failedUrl && rate(item) < rate(failed))
    .sort((a, b) => rate(b) - rate(a))[0];
}

export function hasQualityOptions(song: Track) {
  return (
    (!song.source || song.source === 'saavn') &&
    new Set(song.downloadUrl?.filter((x) => x?.url && rate(x)).map(rate)).size > 1
  );
}
