import { trackKey, unavailable } from '../domain/tracks';
import { firstArtistName } from '../domain/userdata';
import { type Track } from '../domain/music';
import { rotate, calendarDay } from '../library/listening';
import { artistName } from './versions';
import { songSignature } from '../player/shuffle';

export function monday(date: Date) {
  const day = new Date(date);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return calendarDay(day);
}
export function discoveryQueries(artists: string[], languages: string[], seed: string) {
  const styles = rotate(['indie', 'new releases', 'pop', 'hits'], seed);
  const queries = rotate([...new Set(artists.filter(Boolean))], seed)
    .slice(0, 2)
    .map((name) => name + ' songs');
  for (let i = 0; queries.length < 4; i++)
    queries.push([languages[i % languages.length], styles[i]].filter(Boolean).join(' '));
  return queries;
}

// Keep the week's available picks in their original order, then fill gaps
// with new songs. Avoid a run of one artist while alternatives remain.
export function weeklySongs(
  pool: Track[],
  known: Track[],
  artists: string[],
  languages: string[],
  seed: string,
  previous: string[] = [],
) {
  const preferred = new Set(artists.map(artistName));
  const rank = new Map(previous.map((id, i) => [id, i]));
  const seenIds = new Set(known.map(trackKey).filter((id) => !rank.has(id)));
  const seenNames = new Set(known.map(songSignature));
  const buckets = new Map<string, Track[]>();
  const result: Track[] = [];
  const weight = (song: Track) =>
    (preferred.has(artistName(firstArtistName(song))) ? 2 : 0) +
    (languages.includes(song.language?.toLowerCase() || '') ? 1 : 0);
  const candidates = rotate(pool, seed)
    .filter((s) => !unavailable(s))
    .map((song) => ({
      song,
      position: rank.get(trackKey(song)) ?? previous.length + 3 - weight(song),
    }))
    .sort((a, b) => a.position - b.position);
  for (const { song, position } of candidates) {
    const id = trackKey(song),
      signature = songSignature(song);
    if (seenIds.has(id) || (position >= previous.length && seenNames.has(signature))) continue;
    seenNames.add(signature);
    seenIds.add(id);
    if (position < previous.length) result.push(song);
    else {
      const artist = artistName(firstArtistName(song)) || id;
      const list = buckets.get(artist) ?? [];
      list.push(song);
      buckets.set(artist, list);
    }
  }
  for (let index = 0; result.length < 30; index++) {
    const start = result.length;
    for (const list of buckets.values()) {
      if (list[index]) result.push(list[index]);
      if (result.length === 30) break;
    }
    if (start === result.length) break;
  }
  return result.slice(0, 30);
}
