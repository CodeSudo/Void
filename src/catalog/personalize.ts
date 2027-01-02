import { blend, explain, type TasteLevel } from '../library/picks';
import { isRecord, isTrack, type Artist, type CatalogItem, type Playlist, type Track } from '../domain/music';
import { trackKey, unavailable, credit } from '../domain/tracks';
import { albumOf } from '../domain/metadata';
import { firstArtistName } from '../domain/userdata';
import { uniqueTracks } from '../library/discovery';
import { rotate } from '../library/listening';

export const sectionNames = {
  shortcuts: 'Library shortcuts',
  recent: 'Jump back in',
  releases: 'New from artists you follow',
  daily: 'Daily mixes',
  moods: 'Mood mixes',
  discovery: 'Discover music',
};
export type Section = keyof typeof sectionNames;
export const defaultHome = Object.keys(sectionNames).filter((id) => id !== 'moods') as Section[];
export function parseHome(value: unknown): Section[] {
  if (!Array.isArray(value)) return defaultHome;
  const ids = value.filter((id): id is Section => typeof id === 'string' && Object.hasOwn(sectionNames, id));
  return ids.length ? [...new Set(ids)] : defaultHome;
}
export function reorderHome(list: Section[], id: Section, offset: number) {
  const from = list.indexOf(id),
    to = from + offset;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const result = list.slice();
  result.splice(from, 1);
  result.splice(to, 0, id);
  return result;
}

export interface Release {
  item: CatalogItem;
  artist: Artist;
  date: string;
  order: number;
}

// Some catalog versions return singles as albums, while others return
// playable songs. A track ID and its parent album ID are not interchangeable.
export function singleRelease(item: CatalogItem): CatalogItem | null {
  if (item.type === 'album') return item;
  if (!unavailable(item)) return { ...item, type: 'song' };
  const album = albumOf(item);
  if (album?.id) return { ...item, id: album.id, name: album.name || item.name, type: 'album' };
  return item.type === 'song' ? null : { ...item, type: 'album' };
}

// The artist API includes popular back-catalog entries even in a latest-first response.
// Only use recent dated recordings, or current-year items where only a year is known.
export function recentReleases(data: unknown, artist: Artist, today: Date): Release[] {
  if (!isRecord(data)) return [];
  const end = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const output: Release[] = [];
  for (const field of ['singles', 'topSongs', 'topAlbums']) {
    const rows = data[field];
    if (!Array.isArray(rows)) continue;
    for (const raw of rows) {
      if (!isRecord(raw) || !isTrack(raw) || !raw.name || !raw.id) continue;
      const item =
        field === 'singles' ? singleRelease(raw) : { ...raw, type: field === 'topAlbums' ? 'album' : 'song' };
      if (!item || (item.type === 'song' && unavailable(item))) continue;
      const text = String(raw.releaseDate || '').trim();
      const date = text.slice(0, 10);
      let order: number;
      if (text && !/^\d{4}$/.test(text)) {
        if (!/^\d{4}-\d\d-\d\d(?:T.*| .*)?$/.test(text)) continue;
        order = Date.parse(date + 'T00:00:00Z');
        if (
          !Number.isFinite(order) ||
          new Date(order).toISOString().slice(0, 10) !== date ||
          order > end ||
          end - order > 90 * 86400000
        )
          continue;
      } else {
        if (Number(text || raw.year) !== today.getFullYear()) continue;
        order = 0;
      }
      output.push({
        item,
        artist,
        date: order ? date : String(today.getFullYear()),
        order,
      });
    }
  }
  return output;
}
export function releaseShelf(entries: Release[], visible: (song: Track) => boolean) {
  const seen = new Set<string>();
  const albums = new Set<string>();
  return entries
    .slice()
    .sort((a, b) => b.order - a.order)
    .filter(({ item }) => {
      const album = item.type === 'album';
      if (!album && !visible(item)) return false;
      const id = (album ? 'album:' : 'song:') + item.id;
      const albumId = String(album ? item.id : item.albumId || (isRecord(item.album) && item.album.id) || '');
      if (seen.has(id) || (albumId && albums.has(albumId))) return false;
      seen.add(id);
      if (albumId) albums.add(albumId);
      return true;
    });
}

const fold = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase();
const tags: Record<string, RegExp> = {
  Party: /\b(party|dance|club)\b/i,
  Romance: /\b(romance|romantic|love)\b/i,
  Sad: /\b(sad|heartbreak|breakup)\b/i,
  Workout: /\b(workout|gym|running)\b/i,
  Chill: /\b(chill|lo-?fi|relax)\b/i,
  Retro: /\b(retro|classics|oldies)\b/i,
};
export interface Taste {
  level?: TasteLevel;
  liked: Track[];
  history: Track[];
  playlists: Playlist[];
  followed: Artist[];
}
export function moodSongs(
  { liked, history, playlists, followed, level = 'balanced' }: Taste,
  results: Track[],
  language: string,
  mood: string,
  seed: string,
  visible: (song: Track) => boolean,
) {
  const matches = (s: Track) => fold(s.language) === fold(language) && visible(s);
  const library = playlists.filter((p) => tags[mood]?.test(p.name)).flatMap((p) => p.songs);
  const recent = new Set(history.map(trackKey));
  const known = new Set([...liked, ...history].map(trackKey));
  const favorites = new Set(
    [
      ...followed.map((a) => fold(a.name)),
      ...[...history, ...liked, ...library].map((s) => fold(firstArtistName(s))),
    ].filter(Boolean),
  );
  const songs = uniqueTracks([...results.filter(isTrack), ...library]).filter(matches);
  const ranks = rotate(songs, seed + language + mood).map((song) => {
    const id = trackKey(song);
    const affinity = credit(song)
      .split(',')
      .some((a) => favorites.has(fold(a)));
    return { song, score: (known.has(id) ? 4 : 0) + (affinity ? 3 : 0) - (recent.has(id) ? 2 : 0) };
  });
  const familiar = ranks.filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  const discovery = ranks.filter((r) => r.score <= 0);
  return blend(
    familiar.map((x) => x.song),
    discovery.map((x) => x.song),
    level,
    24,
  ).map((song) =>
    explain(
      song,
      language + ' ' + mood + ' mix',
      known.has(trackKey(song))
        ? 'You saved or played this track and it matches the selected language.'
        : 'This matches your chosen language and the ' +
            mood.toLowerCase() +
            ' mood search or a playlist with that theme.',
    ),
  );
}
