import { type Track } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { firstArtistName } from '../domain/userdata';
import { uniqueTracks } from './discovery';
import { rotate, calendarDay } from './listening';
import { cutoff, type Listen } from './playHistory';
import { artistKey, blend, explain, type TasteLevel } from './picks';

export const periods = ['Morning', 'Afternoon', 'Evening'] as const;
export type Period = (typeof periods)[number];
export const periodOf = (time: number): Period => {
  const hour = new Date(time).getHours();
  return hour >= 5 && hour < 12 ? 'Morning' : hour >= 12 && hour < 17 ? 'Afternoon' : 'Evening';
};

function increment(map: Map<string, number>, key: string) {
  if (key) map.set(key, (map.get(key) ?? 0) + 1);
}
const language = (s: Track) => s.language?.trim().toLowerCase() ?? '';
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const most = (counts: Map<string, number>) => [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
const plays = (count: number) => count + (count === 1 ? ' play' : ' plays');

export function daylist({
  uid,
  now,
  period,
  events,
  saved,
  trending,
  followed,
  languages,
  taste,
}: {
  uid: string;
  now: number;
  period: Period;
  events: Listen[];
  saved: Track[];
  trending: Track[];
  followed: string[];
  languages: string[];
  taste: TasteLevel;
}) {
  const seed = uid + calendarDay(new Date(now)) + period;
  const start = cutoff(now, 90);
  const slot = new Map<string, number>(),
    artists = new Map<string, number>(),
    langs = new Map<string, number>();
  const following = new Set(followed.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const known = uniqueTracks([...events.map((e) => e.song), ...saved]);
  for (const { song, at } of events) {
    if (at < start || at > now || periodOf(at) !== period) continue;
    increment(slot, trackKey(song));
    increment(artists, artistKey(song));
    increment(langs, language(song));
  }
  const fresh = uniqueTracks(trending, known);
  const place = period.toLowerCase();
  const rank = (songs: Track[], familiar: boolean) =>
    rotate(songs, seed)
      .map((song) => {
        const by = artistKey(song),
          lang = language(song);
        const n = slot.get(trackKey(song)) || 0;
        const a = artists.get(by) || 0,
          l = langs.get(lang) || 0;
        const preferred = following.has(by);
        const selected = languages.includes(lang);
        const score =
          (n ? 10 + Math.min(n, 8) : 0) +
          (a ? 5 + Math.min(a, 4) : 0) +
          (l ? 3 : 0) +
          (preferred ? 2 : 0) +
          Number(selected);
        const reason = n
          ? 'You played this song ' + (n === 1 ? 'once' : n + ' times') + ' in the ' + place + '.'
          : a
            ? firstArtistName(song) + ' is part of your ' + place + ' listening.'
            : l
              ? cap(lang) + ' music features in your ' + place + ' listening.'
              : preferred
                ? 'You follow ' + firstArtistName(song) + '.'
                : selected
                  ? cap(lang) + ' is one of your music languages.'
                  : familiar
                    ? 'This pick comes from your library or listening history.'
                    : 'A catalog pick to try in your ' + place + ' mix.';
        return { song, score, reason };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
      .map((x) => explain(x.song, period + ' Daylist', x.reason));
  return blend(rank(known, true), rank(fresh, false), taste, 30);
}

export type Badge = { label: string; title: string; detail: string };
export function personality(events: Listen[], now: number): Badge[] {
  const start = cutoff(now);
  const artists = new Map<string, number>(),
    langs = new Map<string, number>(),
    times = new Map<string, number>();
  const names = new Map<string, string>(),
    unique = new Set<string>();
  let n = 0;
  for (const { at, song } of events) {
    if (at < start || at > now) continue;
    n++;
    unique.add(trackKey(song));
    const key = artistKey(song);
    increment(artists, key);
    names.set(key, firstArtistName(song));
    increment(langs, language(song));
    increment(times, new Date(at).getHours() < 5 ? 'Night' : periodOf(at));
  }
  if (!n) return [];
  const top = most(artists),
    lang = most(langs),
    when = most(times);
  const badges: Badge[] = [];
  if (lang)
    badges.push({
      label: 'Top language',
      title: cap(lang[0]) + ' fan',
      detail: plays(lang[1]) + ' in ' + cap(lang[0]),
    });
  if (top)
    badges.push({
      label: 'Top artist',
      title: names.get(top[0]) || top[0],
      detail: plays(top[1]) + ' in 30 days',
    });
  if (when) {
    const label: Record<string, string> = {
      Night: 'Night owl',
      Morning: 'Early bird',
      Afternoon: 'Afternoon regular',
      Evening: 'Evening listener',
    };
    badges.push({
      label: 'Listening time',
      title: label[when[0]],
      detail:
        plays(when[1]) +
        ' ' +
        (
          {
            Night: 'after midnight',
            Morning: 'before noon',
            Afternoon: 'in the afternoon',
            Evening: 'in the evening',
          } as Record<string, string>
        )[when[0]],
    });
  }
  if (n >= 5)
    badges.push({
      label: 'Listening style',
      title: unique.size / n >= 0.7 ? 'Explorer' : 'Repeat listener',
      detail: unique.size + ' unique ' + (unique.size === 1 ? 'song' : 'songs') + ' in ' + plays(n),
    });
  return badges;
}
