import { createContext } from 'react';
import { type Track, isRecord } from '../domain/music';
import { getName, getDesc } from '../domain/display';
import { trackKey } from '../domain/tracks';
import type { LyricsState } from '../player/lrc';
import { searchKey } from './searchWords';

export type SongMatch = { name: string; artist: string };
export class LyricIndex {
  // Session memory only. Workspace is recreated on sign-out and private mode changes.
  private readonly rows = new Map<string, { song: SongMatch; text: string }>();
  remember(song: Track, data: LyricsState) {
    const text =
      data.status === 'plain'
        ? data.plain
        : data.status === 'synced'
          ? data.lines.map((line) => line.text).join(' ')
          : '';
    if (typeof text !== 'string' || !text.trim()) return;
    const id = trackKey(song);
    this.rows.delete(id);
    this.rows.set(id, {
      song: { name: getName(song), artist: getDesc(song) },
      text: searchKey(text.slice(0, 24000)),
    });
    if (this.rows.size > 40) this.rows.delete(this.rows.keys().next().value!);
  }
  find(value: string) {
    const term = searchKey(value);
    return term.length >= 3
      ? [...this.rows.values()]
          .reverse()
          .filter((row) => row.text.includes(term))
          .map((row) => row.song)
      : [];
  }
}
export const LyricsContext = createContext<LyricIndex | null>(null);
export function matchedSongs(local: SongMatch[], remote: unknown) {
  const rows = Array.isArray(remote) ? remote.slice(0, 8) : [];
  const seen = new Set<string>();
  const result: SongMatch[] = [];
  for (const row of [...local, ...rows]) {
    if (!isRecord(row) || typeof row.name !== 'string' || !row.name.trim() || typeof row.artist !== 'string')
      continue;
    const key = searchKey(row.name + ' ' + row.artist);
    if (!seen.has(key)) result.push({ name: row.name, artist: row.artist });
    seen.add(key);
  }
  return result;
}
