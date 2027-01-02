import type { Track } from '../domain/music';
import type { Rank } from '../domain/userdata';
import { statKey, statTitle, topOf } from '../domain/userdata';
import { type SongRef, validRef } from '../domain/invites';
import { sameTrack, unavailable } from '../domain/tracks';
import { fold } from './library';
import { explain } from './picks';

type RankRow = Rank & { key: string };
function identity(row: RankRow): SongRef | null {
  const parts = /^(saavn|youtube)_(.+)$/.exec(row.key);
  if (!parts) return null;
  const ref = { source: parts[1], id: row.recordingId || parts[2], name: row.name };
  return validRef(ref) && statKey(ref.source + '_' + ref.id) === row.key ? ref : null;
}

// Pre-existing rankings kept a sanitized key. Keep the recording identity and
// rank order, even when some lookups fail or two recordings share a title.
export async function recapSongs(
  ranks: Record<string, Rank>,
  library: Track[],
  period: string,
  resolve: (ref: SongRef, signal: AbortSignal) => Promise<Track | null>,
  signal: AbortSignal,
) {
  const rows = topOf(ranks, 150);
  const saved = new Map<string, Track>();
  for (const song of library) {
    if (unavailable(song)) continue;
    const key = (song.source || 'saavn') + '_' + song.id;
    if (!saved.has(key)) saved.set(key, song);
  }
  const list = Array<Track | null>(rows.length).fill(null);
  const missing: { index: number; ref: SongRef }[] = [];
  const accept = (i: number, ref: SongRef, song?: Track | null) => {
    if (!song || unavailable(song) || !sameTrack(song, ref)) return;
    const row = rows[i];
    if (!row.recordingId && fold(statTitle(song)).trim() !== fold(row.name).trim()) return;
    list[i] = explain(
      song,
      period + ' recap',
      'Ranked #' + (i + 1) + ' with ' + row.n + (row.n === 1 ? ' play.' : ' plays.'),
    );
  };
  rows.forEach((row, index) => {
    const ref = identity(row);
    if (!ref) return;
    accept(index, ref, saved.get(ref.source + '_' + ref.id));
    if (!list[index]) missing.push({ ref, index });
  });
  let cursor = 0;
  const worker = async () => {
    while (!signal.aborted && cursor < missing.length) {
      const { ref, index } = missing[cursor++];
      try {
        const track = await resolve(ref, signal);
        if (!signal.aborted) accept(index, ref, track);
      } catch {
        /* Keep the rest of the playlist playable. */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, worker));
  const songs = list.filter((song): song is Track => !!song);
  return { songs, skipped: rows.length - songs.length };
}
