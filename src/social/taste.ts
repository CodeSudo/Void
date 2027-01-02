import { type Track, isRecord } from '../domain/music';
import { validRef, songRef, type SongRef } from '../domain/invites';
import { trackKey, sameTrack, unavailable } from '../domain/tracks';
import { firstArtistName } from '../domain/userdata';
import { fold } from '../library/library';
import { rotate, calendarDay } from '../library/listening';
import { profileFields } from '../library/playlistProfile';

export type Pick = SongRef & { artist: string; language: string };
export type Shelf = { name: string; songs: Pick[] };
export type Profile = {
  uid: string;
  handle: string;
  bio: string;
  avatar: string;
  lists: Shelf[];
  revision: string;
};
export const handlePattern = /^[a-z0-9_]{3,24}$/;
export const handleOf = (s: string) => s.trim().toLowerCase().replace(/^@/, '');
export const profileLink = (handle: string) => location.origin + location.pathname + '#/profile/' + handle;
export const fromProfileHash = (hash: string) => /^#\/profile\/([a-z0-9_]{3,24})$/i.exec(hash)?.[1]?.toLowerCase();
export const MAX_LISTS = 4;
export const MAX_PICKS = 100;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function publicPick(song: Track): Pick {
  return { ...songRef(song), artist: firstArtistName(song).slice(0, 90), language: text(song.language, 32) };
}
function parsePick(s: unknown): Pick[] {
  if (!validRef(s)) return [];
  return [
    { source: s.source, id: s.id, name: s.name, artist: text(s.artist, 90), language: text(s.language, 32) },
  ];
}
export function publication(name: string, songs: Track[]): Shelf {
  return {
    name: text(name, 120) || 'Playlist',
    songs: songs.slice(0, MAX_PICKS).map(publicPick).filter(validRef),
  };
}
export function readProfile(uid: string, data: unknown): Profile | null {
  if (
    !isRecord(data) ||
    typeof data.handle !== 'string' ||
    !handlePattern.test(data.handle) ||
    typeof data.revision !== 'string' ||
    !Array.isArray(data.lists)
  )
    return null;
  const lists = data.lists.slice(0, MAX_LISTS).flatMap((row): Shelf[] => {
    if (!isRecord(row) || typeof row.name !== 'string' || !Array.isArray(row.songs)) return [];
    return [{ name: text(row.name, 120), songs: row.songs.slice(0, MAX_PICKS).flatMap(parsePick) }];
  });
  return {
    uid,
    handle: data.handle,
    revision: data.revision,
    bio: text(data.bio, 180),
    avatar: profileFields({ cover: data.avatar }).image || '',
    lists,
  };
}

function unique(profile: Profile) {
  const seen = new Set<string>();
  return profile.lists
    .flatMap((list) => list.songs)
    .filter((song) => {
      const k = trackKey(song);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}
function overlap(a: Pick[], b: Pick[], key: (song: Pick) => string) {
  const left = new Set(a.map(key).filter(Boolean)),
    right = new Set(b.map(key).filter(Boolean));
  if (!left.size || !right.size) return null;
  const count = [...left].filter((k) => right.has(k)).length;
  return { count, ratio: (2 * count) / (left.size + right.size) };
}
export function compatibility(a: Profile, b: Profile) {
  const left = unique(a),
    right = unique(b);
  const recordings = overlap(left, right, trackKey);
  if (!recordings) return null;
  const artists = overlap(left, right, (s) => fold(s.artist).trim());
  const languages = overlap(left, right, (s) => fold(s.language).trim());
  const weight = 5 + (artists ? 4 : 0) + (languages ? 1 : 0);
  const score = Math.round(
    (100 * (recordings.ratio * 5 + (artists?.ratio ?? 0) * 4 + (languages?.ratio ?? 0))) / weight,
  );
  return { score, tracks: recordings.count, artists: artists?.count ?? 0, languages: languages?.count ?? 0 };
}

// Canonical pair order gives both people the same mix on the same calendar day.
export function blendForTwo(a: Profile, b: Profile, day = calendarDay(new Date())) {
  const [first, second] = a.uid < b.uid ? [a, b] : [b, a];
  const seed = JSON.stringify([first.uid, second.uid, day]);
  const left = rotate(unique(first), seed + '1'),
    right = rotate(unique(second), seed + '2');
  if (!left.length || !right.length) return [];
  const one = new Set(left.map(trackKey)),
    two = new Set(right.map(trackKey));
  const shared = left.filter((s) => two.has(trackKey(s)));
  const x = left.filter((s) => !two.has(trackKey(s))),
    y = right.filter((s) => !one.has(trackKey(s)));
  const result: Pick[] = [];
  for (let i = 0; result.length < 30 && i < Math.max(shared.length, x.length, y.length); i++) {
    for (const pick of [shared[i], x[i], y[i]]) if (pick && result.length < 30) result.push(pick);
  }
  return result;
}

// Only catalog identities cross accounts. Never play a URL from another user.
export async function resolvePicks(
  picks: Pick[],
  local: Track[],
  lookup: (ref: SongRef, signal: AbortSignal) => Promise<Track | null>,
  signal: AbortSignal,
) {
  const known = new Map(local.filter((s) => !unavailable(s)).map((s) => [trackKey(s), s]));
  const result: (Track | undefined)[] = picks.map((s) => known.get(trackKey(s)));
  let cursor = 0;
  async function worker() {
    while (!signal.aborted && cursor < picks.length) {
      const i = cursor++;
      if (result[i]) continue;
      const pick = picks[i];
      if (pick.source === 'youtube') {
        result[i] = {
          id: pick.id,
          source: pick.source,
          name: pick.name,
          primaryArtists: pick.artist,
          language: pick.language,
        };
        continue;
      }
      try {
        const song = await lookup(pick, signal);
        if (!signal.aborted && song && sameTrack(song, pick) && !unavailable(song)) result[i] = song;
      } catch {
        /* Preserve the other recordings in order. */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, picks.length) }, worker));
  return result.filter((s): s is Track => !!s);
}
