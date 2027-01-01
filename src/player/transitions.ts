import type { Repeat, Track } from '../domain/music';
import { audioSource } from '../domain/quality';

export function advanceIndex(size: number, index: number, repeat: Repeat, shuffle: boolean, random = Math.random) {
  if (index < 0 || index >= size || repeat === 'one') return null;
  if (shuffle && size > 1) {
    const choice = Math.floor(random() * (size - 1));
    return choice >= index ? choice + 1 : choice;
  }
  if (index + 1 < size) return index + 1;
  return repeat === 'all' ? 0 : null;
}
export function preloadURL(
  current: Track | null,
  next: Track | undefined,
  quality: string,
  options: { following: boolean; online: boolean; saveData: boolean; gapless: boolean; crossfade: number },
) {
  if (
    !current ||
    !next ||
    current.source === 'youtube' ||
    next.source === 'youtube' ||
    options.following ||
    !options.online ||
    options.saveData ||
    (!options.gapless && !options.crossfade)
  )
    return '';
  return audioSource(next, quality)?.url || '';
}

type Timing = Pick<HTMLMediaElement, 'duration' | 'currentTime' | 'playbackRate'>;
export function overlapMs(
  seconds: number,
  out: Timing,
  incoming: Pick<HTMLMediaElement, 'duration' | 'readyState'>,
) {
  if (
    seconds <= 0 ||
    incoming.readyState < 3 ||
    !Number.isFinite(out.duration) ||
    !Number.isFinite(incoming.duration) ||
    out.playbackRate <= 0
  )
    return 0;
  const left = (out.duration - out.currentTime) / out.playbackRate;
  // Respect speed, don't consume more than half of a short recording, and
  // shorten the fade if the incoming element only became ready late.
  const limit = Math.min(
    seconds,
    out.duration / (out.playbackRate * 2),
    incoming.duration / (out.playbackRate * 2),
  );
  return left > 0.075 && left <= limit ? Math.round(left * 1000) : 0;
}
