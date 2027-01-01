import type { Track, Artwork } from './music';
import { credit } from './tracks';
const FALLBACK =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#1a1a28"/><circle cx="5" cy="5" r="2" fill="#2c2c44"/></svg>',
  );

export const decode = (s: string) => {
  if (typeof s !== 'string' || !s.includes('&')) return s;
  const t = document.createElement('textarea');
  t.innerHTML = s;
  return t.value;
};
export const getImg = (i?: Artwork) => (Array.isArray(i) ? i[i.length - 1]?.url || i[0]?.url : i) || FALLBACK;
export const getName = (i?: Track | null) => decode(i?.name || i?.title || 'Unknown');
export const getDesc = (song: Track) => decode(credit(song)).replace(/\s*[-–—]\s*Topic$/i, '');

export const formatTime = (s: number) => {
  if (isNaN(s)) return '0:00';
  const min = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${min}:${sec < 10 ? '0' + sec : sec}`;
};
