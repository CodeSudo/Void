import { isRecord, type Track } from '../domain/music';
import { mergeStats, topOf, type Stats } from '../domain/userdata';
import type { Year } from './listening';

export interface Month extends Stats {
  days: Record<string, number>;
}
export function getMonth(year: Year | undefined, index: number): Month | undefined {
  const entry = year?.details?.[index];
  if (
    !entry ||
    !Number.isInteger(entry.plays) ||
    !Number.isFinite(entry.seconds) ||
    !isRecord(entry.days) ||
    !isRecord(entry.songs) ||
    !isRecord(entry.artists)
  )
    return;
  return entry;
}

// Keep the annual document bounded. Monthly rankings need names and counts,
// but don't need another twelve copies of artist images and recording URLs.
function compact(items: Stats['songs']) {
  return Object.fromEntries(
    topOf(items, 20).map(({ key, n, name, artist }) => [key, artist ? { n, name, artist } : { n, name }]),
  );
}
export function addMonthPlay(
  previous: Month | undefined,
  song: Track,
  seconds: number,
  date: Date,
  play: boolean,
): Month {
  const days = { ...previous?.days };
  if (!play)
    return {
      ...(previous || { days, plays: 0, since: date.getTime(), artists: {}, songs: {} }),
      seconds: (previous?.seconds || 0) + seconds,
    };
  const stats = mergeStats(previous, song, seconds, date.getTime());
  const day = date.getDate();
  days[day] = (days[day] || 0) + 1;
  return { ...stats, days, songs: compact(stats.songs), artists: compact(stats.artists) };
}

const serial = (year: number, month: number, day: number) => Date.UTC(year, month, day) / 86400000;

// Compare local calendar labels, not 24 hour intervals across daylight saving.
export function streaks(years: Record<string, Year>, today: Date) {
  const now = serial(today.getFullYear(), today.getMonth(), today.getDate());
  const dates = new Set<number>();
  for (const year of Object.values(years)) {
    for (let m = 0; m < 12; m++) {
      const days = getMonth(year, m)?.days;
      if (!days) continue;
      const end = new Date(year.year, m + 1, 0).getDate();
      for (let d = 1; d <= end; d++) {
        const id = serial(year.year, m, d);
        if (days[d] > 0 && id <= now) dates.add(id);
      }
    }
  }
  let last = -Infinity,
    run = 0,
    longest = 0;
  for (const id of [...dates].sort((a, b) => a - b)) {
    run = last + 1 === id ? run + 1 : 1;
    last = id;
    longest = Math.max(longest, run);
  }
  return { current: last >= now - 1 ? run : 0, longest, today: dates.has(now) };
}
