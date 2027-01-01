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

// Keep the listening history intact when switching shuffle off. An explicit
// queue edit takes precedence over restoring a previous order.
export function restoreUpcoming(plan: ReturnType<typeof shuffledQueue>, current: number) {
  const remaining = plan.order.slice(current + 1).sort((a, b) => a - b);
  return [...plan.queue.slice(0, current + 1), ...remaining.map((i) => plan.original[i])];
}
