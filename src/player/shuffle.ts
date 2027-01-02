import { artistName, recording } from '../catalog/versions';
import { credit, unavailable } from '../domain/tracks';
import type { Track } from '../domain/music';
import { trackKey } from '../domain/tracks';

// Build the actual play order once. A duplicate belongs to the next round,
// so even a saved queue with intentional repeats gets a full first pass.
export function shuffledQueue(songs: Track[], current = -1, random = Math.random) {
  const counts = new Map<string, number>();
  const rounds: number[][] = [];
  const order: number[] = [];
  for (let i = 0; i < songs.length; i++) {
    const key = trackKey(songs[i]);
    const round = counts.get(key) ?? 0;
    counts.set(key, round + 1);
    if (i <= current) order.push(i);
    else (rounds[round] ??= []).push(i);
  }
  for (const round of rounds) {
    if (!round) continue;
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [round[i], round[j]] = [round[j], round[i]];
    }
    if (order.length && round.length > 1 && trackKey(songs[order[order.length - 1]]) === trackKey(songs[round[0]]))
      [round[0], round[1]] = [round[1], round[0]];
    order.push(...round);
  }
  return { original: songs, order, queue: order.map((i) => songs[i]) };
}

// Only the queue copy is marked. A like, saved playlist or remote handoff
// must not turn a suggested recording into a permanent recommendation.
const extra = Symbol('Smart Shuffle');
export const suggested = (song: Track) => extra in song;
export function songSignature(song: Track) {
  const who = artistName(credit(song));
  const { name, version } = recording(song.name);
  return who ? JSON.stringify([who, name.toLowerCase(), version]) : trackKey(song);
}

export function smartQueue(songs: Track[], candidates: Track[], random = Math.random) {
  const plan = shuffledQueue(songs, -1, random);
  const ids = new Set(songs.map(trackKey));
  const titles = new Set(songs.map(songSignature));
  const suggestions = candidates.filter((song) => {
    if (unavailable(song) || ids.has(trackKey(song)) || titles.has(songSignature(song))) return false;
    ids.add(trackKey(song));
    titles.add(songSignature(song));
    return true;
  });
  const queue: Track[] = [];
  const order: number[] = [];
  let at = 0;
  plan.queue.forEach((song, i) => {
    queue.push(song);
    order.push(plan.order[i]);
    if ((i + 1) % 3 === 0 || (songs.length < 3 && i === songs.length - 1)) {
      const pick = suggestions[at++];
      if (pick) {
        const copy = { ...pick, [extra]: true };
        queue.push(copy);
        order.push(-1);
      }
    }
  });
  return { original: songs, queue, order };
}

// Keep the listening history intact when switching shuffle off. An explicit
// queue edit takes precedence over restoring a previous order.
export function restoreUpcoming(plan: ReturnType<typeof shuffledQueue>, current: number) {
  const remaining = plan.order
    .slice(current + 1)
    .filter((i) => i >= 0)
    .sort((a, b) => a - b);
  return [...plan.queue.slice(0, current + 1), ...remaining.map((i) => plan.original[i])];
}
