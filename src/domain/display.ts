import type { Track, Artwork } from './music';
import { credit } from './tracks';
const FALLBACK =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#342860"/><g transform="rotate(-23 50 50)" fill="none" stroke="#beadff" stroke-width="4"><ellipse cx="50" cy="50" rx="31" ry="42"/><ellipse cx="50" cy="50" rx="23" ry="34"/><ellipse cx="50" cy="50" rx="15" ry="26"/></g><circle cx="50" cy="50" r="6" fill="#ffd969"/></svg>',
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
