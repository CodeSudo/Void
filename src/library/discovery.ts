import { explain, blend, type TasteLevel } from './picks';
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

export function radioMix(
  seed: Track | null,
  saved: Track[],
  trending: Track[],
  skip: Track[],
  taste: TasteLevel,
  context: string,
) {
  const rank = (pool: Track[]) => (seed ? radioSongs(seed, pool, skip) : uniqueTracks(pool, skip).slice(0, 20));
  const known = new Set(saved.map(trackKey));
  const fresh = trending.filter((song) => !known.has(trackKey(song)));
  const artists = new Set(seed ? creditsOf(seed).map((p) => fold(p.name)) : []);
  const album = seed && fold(albumOf(seed)?.name);
  return blend(rank(saved), rank(fresh), taste, 20).map((song) => {
    const who = creditsOf(song).find((p) => artists.has(fold(p.name)));
    const reason = who
      ? who.name + ' is credited on this and the starting track.'
      : album && fold(albumOf(song)?.name) === album
        ? 'This song is from the same album as the starting track.'
        : seed?.language && fold(seed.language) === fold(song.language)
          ? 'It shares the starting track’s language, ' + seed.language + '.'
          : known.has(trackKey(song))
            ? 'A familiar pick from your library or listening history.'
            : 'A trending song to try outside your usual rotation.';
    return explain(song, context, reason);
  });
}
