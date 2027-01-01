import { credit, trackKey, unavailable, playableTime } from '../domain/tracks';
import type { Track } from '../domain/music';
import { fold } from '../library/library';

export const versionLabels = ['Original', 'Unplugged', 'Live', 'Instrumental', 'Remix', 'Cover'] as const;
export type Version = (typeof versionLabels)[number];

const patterns: [Version, RegExp][] = [
  ['Remix', /\b(remix(?:es)?|rework|mashup|slowed|sped up|lo[ -]?fi|nightcore)\b/i],
  ['Instrumental', /\b(instrumental|karaoke)\b/i],
  ['Unplugged', /\b(unplugged|acoustic|stripped)\b/i],
  ['Live', /\blive\b/i],
  ['Cover', /\bcover\b/i],
];

// Strip recording labels only in title suffixes. "Live Forever" is a song title.
export function recording(title: string) {
  let version: Version = 'Original';
  let name = title.trim();
  const trimLabel = (text: string) => {
    const label = patterns.find(([, re]) => re.test(text));
    if (label && (version === 'Original' || label[0] === 'Remix')) version = label[0];
    return (
      !!label ||
      /^from\s+["“‘\x27]/i.test(text) ||
      /^(?:(?:official|full|hd|music|original|lyric(?:al)?|audio|video|version|song|4k)\s*)+$/i.test(text)
    );
  };
  // Multiple suffixes are common, e.g. (Acoustic) [Official Video].
  for (let i = 0; i < 5; i++) {
    const suffix = name.match(/\(([^()]*)\)$|\[([^\[\]]*)\]$/u);
    const at =
      suffix?.index ?? Math.max(...[' - ', ' – ', ' — ', ' | '].map((divider) => name.lastIndexOf(divider)));
    if (at <= 0 || !trimLabel((suffix ? suffix[1] || suffix[2] || '' : name.slice(at + 3)).trim())) break;
    name = name.slice(0, at).trim();
  }
  const plain = name.match(
    /\s+((?:remix|unplugged|acoustic|live|instrumental|karaoke|cover|lo[ -]?fi)(?: version)?)$/i,
  );
  if (plain && trimLabel(plain[1])) name = name.slice(0, plain.index).trim();
  return { name: name || title, version: version as Version };
}

export const artistName = (value: string) =>
  fold(value)
    .replace(/\s*[-–—]\s*topic$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
function identity(song: Track) {
  const artist = artistName(credit(song));
  let title = fold(recording(song.name).name).replace(/\s+/g, ' ').trim();
  if (artist && title.startsWith(artist + ' - ')) title = title.slice(artist.length + 3);
  return artist && title ? JSON.stringify([artist, title]) : trackKey(song);
}

export function groupRecordings(songs: Track[]) {
  const seen = new Set<string>();
  const groups = new Map<string, { language: string; tracks: Track[] }[]>();
  const order: Track[][] = [];
  for (const song of songs) {
    if (seen.has(trackKey(song))) continue;
    seen.add(trackKey(song));
    const key = identity(song);
    const language = fold(song.language).trim();
    const buckets = groups.get(key) || [];
    let group = buckets.find((bucket) => !language || !bucket.language || bucket.language === language);
    if (!group) {
      group = { language, tracks: [] };
      buckets.push(group);
      groups.set(key, buckets);
      order.push(group.tracks);
    }
    group.language ||= language;
    group.tracks.push(song);
  }
  const rank = (song: Track) =>
    (unavailable(song) ? 4 : 0) +
    (recording(song.name).version === 'Original' ? 0 : 2) +
    (song.source === 'youtube' ? 1 : 0);
  return order.map((group) => group.sort((a, b) => rank(a) - rank(b)));
}

// Keep different takes and alternate cuts. Avoid a second row for a mirror
// when titles, credits, version labels and reported lengths agree.
export function catalogGroups(songs: Track[]) {
  return groupRecordings(songs).map((group) => {
    const kept: Track[] = [];
    for (const song of group) {
      const version = recording(song.name).version;
      const seconds = playableTime(song);
      const mirror = kept.some((other) => {
        if ((song.source || 'saavn') === (other.source || 'saavn')) return false;
        const length = playableTime(other);
        return (
          recording(other.name).version === version && (!seconds || !length || Math.abs(seconds - length) <= 3)
        );
      });
      if (!mirror) kept.push(song);
    }
    return kept;
  });
}
