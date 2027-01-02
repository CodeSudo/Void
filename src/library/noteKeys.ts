import type { TrackEdits } from './playlistTools';
import { trackKey, sameTrack } from '../domain/tracks';
import { isTrack, type Track } from '../domain/music';

// Assign stable IDs to repeated copies in their original playlist order.
// Filtering or sorting for display must not move someone's note.
export function markCopies(songs: Track[]) {
  const used = new Map<string, Set<number>>();
  const next = new Map<string, number>();
  return songs.map((song) => {
    if (!isTrack(song)) return song;
    const key = trackKey(song);
    const ids = used.get(key) ?? new Set<number>();
    let id =
      typeof song.copyId === 'number' && Number.isSafeInteger(song.copyId) && song.copyId >= 0 ? song.copyId : 0;
    if (ids.has(id)) id = next.get(key) ?? 0;
    while (ids.has(id)) id++;
    ids.add(id);
    used.set(key, ids);
    next.set(key, id + 1);
    return id === (song.copyId ?? 0) ? song : { ...song, copyId: id };
  });
}
// Replacing an earlier row with a recording already on the playlist should
// not take the existing recording's note. Assign new copies after the originals.
export function identifyReplacements(originals: Track[], edits: TrackEdits): TrackEdits {
  const pending: Track[] = [];
  const positions: number[] = [];
  const result = new Map(edits);
  for (const [index, track] of edits) {
    if (!track) continue;
    const copy = { ...track };
    delete copy.copyId;
    if (sameTrack(originals[index], copy)) {
      if (originals[index].copyId !== undefined) copy.copyId = originals[index].copyId;
      result.set(index, copy);
    } else {
      pending.push(copy);
      positions.push(index);
    }
  }
  if (pending.length) {
    const assigned = markCopies([...originals, ...pending]);
    positions.forEach((index, i) => result.set(index, assigned[originals.length + i]));
  }
  return result;
}
export function noteKeys(songs: Track[]) {
  return markCopies(songs).map((song) => encodeURIComponent(trackKey(song)) + ':' + (song.copyId ?? 0));
}
