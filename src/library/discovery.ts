import { isProvider, isRecord, type Track } from '../domain/music';
import { trackKey, unavailable } from '../domain/tracks';
import { creditsOf, albumOf } from '../domain/metadata';

export interface SmartRule {
  name: string;
  from: 'all' | 'liked' | 'recent' | 'playlists';
  artist: string;
  language: string;
  provider: string;
}
export function isRule(value: unknown): value is SmartRule {
  return (
    isRecord(value) &&
    typeof value.from === 'string' &&
    ['all', 'liked', 'recent', 'playlists'].includes(value.from) &&
    (value.provider === '' || isProvider(value.provider)) &&
    ['name', 'artist', 'language', 'provider'].every((field) => typeof value[field] === 'string')
  );
}
type Sources = { liked: Track[]; recent: Track[]; playlists: Track[] };
const fold = (s?: string) =>
  String(s || '')
    .trim()
    .toLowerCase();
export function uniqueTracks(songs: Track[], skip: Track[] = []) {
  const seen = new Set(skip.map(trackKey));
  return songs.filter((song) => {
    const key = trackKey(song);
    if (seen.has(key) || unavailable(song)) return false;
    seen.add(key);
    return true;
  });
}
export function smartSongs(rule: SmartRule, sources: Sources) {
  const pool =
    rule.from === 'all' ? [...sources.liked, ...sources.recent, ...sources.playlists] : sources[rule.from];
  return uniqueTracks(pool).filter(
    (song) =>
      (!rule.provider || (song.source || 'saavn') === rule.provider) &&
      (!rule.language || fold(song.language) === fold(rule.language)) &&
      (!rule.artist || creditsOf(song).some((person) => fold(person.name).includes(fold(rule.artist)))),
  );
}

// Only rank tracks the listener already has access to. Never guess another recording by title.
export function radioSongs(seed: Track, pool: Track[], skip: Track[]) {
  const artists = new Set(creditsOf(seed).map((person) => fold(person.name)));
  const language = fold(seed.language),
    album = fold(albumOf(seed)?.name);
  return uniqueTracks(pool, [seed, ...skip])
    .map((song) => {
      const related = creditsOf(song).some((person) => artists.has(fold(person.name)));
      const score =
        (related ? 5 : 0) +
        (language && fold(song.language) === language ? 2 : 0) +
        (album && fold(albumOf(song)?.name) === album ? 3 : 0);
      return { song, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 20)
    .map((x) => x.song);
}
