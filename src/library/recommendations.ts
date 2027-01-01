import { creditsOf } from '../domain/metadata';
import { isRecord, type Playlist, type Track, type TrackId } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { artistName } from '../catalog/versions';
import { playlistKey } from './folders';

export interface ArtistRef {
  id: TrackId;
  name: string;
}
export interface Snooze {
  id: string;
  name: string;
  until: number;
}
export interface Exclusion {
  key: string;
  name: string;
}
export interface Preferences {
  artists: Snooze[];
  playlists: Exclusion[];
}
export const snoozeDuration = 30 * 24 * 60 * 60 * 1000;

export function parseRecommendations(raw: unknown, now = Date.now()): Preferences {
  const artists: Snooze[] = [];
  const playlists: Exclusion[] = [];
  if (isRecord(raw)) {
    if (Array.isArray(raw.artists))
      for (const row of raw.artists) {
        if (
          isRecord(row) &&
          typeof row.id === 'string' &&
          typeof row.name === 'string' &&
          row.name.trim() &&
          typeof row.until === 'number' &&
          row.until > now &&
          Number.isFinite(row.until)
        )
          artists.push({ id: row.id, name: row.name, until: row.until });
      }
    if (Array.isArray(raw.playlists))
      for (const row of raw.playlists) {
        if (
          isRecord(row) &&
          typeof row.key === 'string' &&
          /^(personal|group):.+/.test(row.key) &&
          typeof row.name === 'string'
        )
          playlists.push({ key: row.key, name: row.name });
      }
  }
  return { artists, playlists };
}

export function sameArtist(a: ArtistRef, b: ArtistRef) {
  if (a.id !== '' && b.id !== '') return String(a.id) === String(b.id);
  return !!a.name && artistName(a.name) === artistName(b.name);
}

export function toggleArtist(prefs: Preferences, artist: ArtistRef, now = Date.now()): Preferences {
  const kept = prefs.artists.filter((a) => !sameArtist(a, artist));
  if (kept.length === prefs.artists.length)
    kept.unshift({ id: String(artist.id), name: artist.name, until: now + snoozeDuration });
  return { ...prefs, artists: kept };
}
export function toggleExclusion(prefs: Preferences, entry: Exclusion): Preferences {
  const kept = prefs.playlists.filter((row) => row.key !== entry.key);
  if (kept.length === prefs.playlists.length) kept.unshift(entry);
  return { ...prefs, playlists: kept };
}

// Resolve membership from the live library. Excluding a playlist also covers its
// songs when they appear in likes, history or the trending pool.
export function recommendationPolicy(prefs: Preferences, lists: Playlist[], hidden: Track[]) {
  const excluded = new Set(prefs.playlists.map((p) => p.key));
  const tracks = new Set(hidden.map(trackKey));
  for (const list of lists)
    if (excluded.has(playlistKey(list))) for (const song of list.songs) tracks.add(trackKey(song));

  const snoozed = (person: ArtistRef) => prefs.artists.some((a) => sameArtist(a, person));
  const artistAllowed = (person: ArtistRef) => !snoozed(person);
  const creditsAllowed = (song: Track) => !prefs.artists.length || creditsOf(song).every(artistAllowed);
  const recommendable = (song: Track) => !tracks.has(trackKey(song)) && creditsAllowed(song);
  return { recommendable, artistAllowed, snoozed, creditsAllowed, excluded };
}
