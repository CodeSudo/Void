import { getImg } from '../domain/display';
import type { LibraryCopy } from './changes';

const coverPath =
  /^https:\/\/(?:[a-z0-9-]+\.)*(?:saavncdn\.com|ytimg\.com)\/[^?#]+\.(?:jpe?g|webp|png|avif)(?:[?#]|$)/i;

// Include early playlist tiles and recent likes on first install even if
// their library tabs have never been opened. Avoid prefetching entire imports.
export function savedCovers(copy: LibraryCopy) {
  const tracks = [
    ...copy.liked.slice(-8).reverse(),
    ...(copy.albums ?? []).slice(0, 4),
    ...copy.playlists.slice(0, 4).flatMap((list) => list.songs.slice(0, 4)),
    ...copy.followed.slice(0, 4),
  ];
  const urls = new Set<string>();
  for (const track of tracks) {
    if (!track.image) continue;
    const image = getImg(track.image);
    if (!coverPath.test(image)) continue;
    urls.add(image);
    if (urls.size === 16) break;
  }
  return [...urls];
}

export function prepareCovers(copy: LibraryCopy) {
  if (!('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  const load = () => {
    if (!workers.controller || navigator.onLine === false) return;
    for (const url of savedCovers(copy)) {
      const image = new Image();
      image.referrerPolicy = 'no-referrer';
      image.fetchPriority = 'low';
      image.src = url;
    }
  };
  if (workers.controller) load();
  else workers.addEventListener('controllerchange', load, { once: true });
  return () => workers.removeEventListener('controllerchange', load);
}
