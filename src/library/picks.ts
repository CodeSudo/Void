import type { Track } from '../domain/music';
import { trackKey, unavailable } from '../domain/tracks';
import { firstArtistName } from '../domain/userdata';
import { cutoff, type Listen } from './playHistory';

export const tastes = { familiar: 'More familiar', balanced: 'Balanced', explore: 'More discoveries' };
export type TasteLevel = keyof typeof tastes;
export const parseTaste = (raw: unknown): TasteLevel =>
  raw === 'familiar' || raw === 'explore' ? raw : 'balanced';
export const familiarShare = { familiar: 0.8, balanced: 0.5, explore: 0.2 };

// Only annotate the copy shown in a mix or queue. Personal explanations must
// never follow recordings into shared playlists, saved tracks or handoffs.
const why = Symbol('pick');
type PickInfo = { mix: string; reason: string };
type PickTrack = Track & { [why]?: PickInfo };
export const whyThisSong = (song: PickTrack) => song[why];
export function explain(song: Track, mix: string, reason: string): Track {
  const copy: PickTrack = { ...song, [why]: { mix, reason } };
  return copy;
}

export function blend(known: Track[], fresh: Track[], taste: TasteLevel, limit: number) {
  const result: Track[] = [];
  let i = 0,
    j = 0;
  while (result.length < limit && (i < known.length || j < fresh.length)) {
    const needKnown = i < Math.round((result.length + 1) * familiarShare[taste]);
    const useKnown = j === fresh.length || (needKnown && i < known.length);
    result.push(useKnown ? known[i++] : fresh[j++]);
  }
  return result;
}

export function counts(plays: Listen[], since: number, now: number) {
  const map = new Map<string, { song: Track; count: number; last: number }>();
  for (const { at, song } of plays) {
    if (!at || at < since || at > now) continue;
    const id = trackKey(song),
      prev = map.get(id);
    if (prev) {
      prev.count++;
      if (at >= prev.last) {
        prev.song = song;
        prev.last = at;
      }
    } else map.set(id, { song, count: 1, last: at });
  }
  return map;
}
const times = (n: number) => (n === 1 ? 'once' : n + ' times');
export function onRepeat(plays: Listen[], now: number) {
  return [...counts(plays, cutoff(now), now).values()]
    .filter((x) => !unavailable(x.song))
    .sort((a, b) => b.count - a.count || b.last - a.last)
    .slice(0, 30)
    .map(({ song, count }) =>
      explain(song, 'On Repeat', 'You played this ' + times(count) + ' in the last 30 days.'),
    );
}

export function rediscover(plays: Listen[], saved: Track[], now: number) {
  const start = cutoff(now);
  const played = counts(plays, 1, now);
  const savedIds = new Set(saved.map(trackKey));
  const undated = new Set(plays.filter((e) => !e.at).map((e) => trackKey(e.song)));
  const older = [...played.values()]
    .filter((x) => x.last < start && (x.count >= 2 || savedIds.has(trackKey(x.song))))
    .sort((a, b) => b.count - a.count || a.last - b.last);
  const result: Track[] = [];
  for (const { song, last, count } of older) {
    if (unavailable(song)) continue;
    const when = new Date(last).toLocaleDateString(undefined, { dateStyle: 'medium' });
    result.push(
      explain(
        song,
        'Rediscover',
        'You played this ' + times(count) + '. Your last recorded play was ' + when + '.',
      ),
    );
    if (result.length === 30) return result;
  }
  for (const song of saved) {
    const id = trackKey(song);
    if (played.has(id) || undated.has(id) || unavailable(song)) continue;
    result.push(
      explain(song, 'Rediscover', 'This is in your library with no recorded plays in the last 30 days.'),
    );
    undated.add(id);
    if (result.length === 30) break;
  }
  return result;
}

export function artistKey(song: Track) {
  return firstArtistName(song)
    .toLowerCase()
    .replace(/\s*[-–—]\s*topic$/, '')
    .trim();
}
