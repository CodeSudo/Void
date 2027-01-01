import { albumOf } from '../domain/metadata';
import { isTrack, type Track } from '../domain/music';
import { credit, playableTime, trackKey, unavailable } from '../domain/tracks';
import { fold } from './library';

export const sortLabels = {
  saved: 'Playlist order',
  recent: 'Last added first',
  title: 'Title A–Z',
  artist: 'Artist A–Z',
  duration: 'Shortest first',
  longest: 'Longest first',
  language: 'Language',
};
export type Sort = keyof typeof sortLabels;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function indexPlaylist(songs: Track[]) {
  const seen = new Map<string, number>();
  return songs.map((song, index) => {
    const key = trackKey(song);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, index);
    const title = fold(song.name || song.title);
    const artist = fold(credit(song));
    const language = fold(song.language).trim();
    const duration = playableTime(song);
    const text = [
      title,
      artist,
      fold(song.contributors?.map((person) => person.name).join(' ')),
      fold(albumOf(song)?.name),
      language,
      song.year,
      song.source === 'youtube' ? 'youtube' : 'jiosaavn',
    ].join(' ');
    return { song, index, first, key, title, artist, language, duration, text };
  });
}
export type Entry = ReturnType<typeof indexPlaylist>[number];
export function playlistView(
  rows: Entry[],
  query: string,
  sort: Sort,
  filter = 'all',
  errors: ReadonlySet<string> = new Set(),
) {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  const matches = rows.filter((row) => {
    if (filter === 'issues' && !(unavailable(row.song) || errors.has(row.key))) return false;
    if (filter.startsWith('lang:') && row.language !== filter.slice(5)) return false;
    if ((filter === 'saavn' || filter === 'youtube') && (row.song.source || 'saavn') !== filter) return false;
    return terms.every((term) => row.text.includes(term));
  });
  if (sort === 'recent') matches.reverse();
  else if (sort !== 'saved')
    matches.sort((a, b) => {
      const key = sort === 'longest' ? 'duration' : sort;
      if (!a[key] || !b[key]) return Number(!a[key]) - Number(!b[key]);
      if (key === 'duration') return (sort === 'longest' ? -1 : 1) * (a.duration - b.duration);
      return collator.compare(a[key], b[key]);
    });
  return matches;
}

// Keys are positions in the original visible list, never filtered row numbers.
// Keep legacy rows the current client cannot render when rewriting inline data.
export type TrackEdits = ReadonlyMap<number, Track | null>;
export function editedTracks(raw: Track[], edits: TrackEdits, offset = 0) {
  let visible = offset;
  return raw.flatMap((song) => {
    if (!isTrack(song)) return [song];
    const change = edits.get(visible++);
    return change === null ? [] : [change ?? song];
  });
}
