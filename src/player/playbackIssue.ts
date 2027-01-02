export const playbackMessages = {
  offline: 'You’re offline. Reconnect to resume.',
  blocked: 'Your browser paused playback. Press Retry to start.',
  network: 'Audio was interrupted. Check your connection.',
  format: 'This audio couldn’t be decoded.',
  unavailable: 'This recording isn’t available.',
  player: 'The player couldn’t start. Try again in a moment.',
  unknown: 'This track couldn’t be played.',
};
export type PlaybackIssue = keyof typeof playbackMessages;

export function audioIssue(error: unknown, mediaCode?: number, online = navigator.onLine): PlaybackIssue | null {
  // Ignore interruptions caused by a user pausing or changing the source.
  if (error instanceof Error && error.name === 'AbortError') return null;
  if (error instanceof Error && error.name === 'NotAllowedError') return 'blocked';
  if (!online) return 'offline';
  if (mediaCode === 2) return 'network';
  if (mediaCode === 3) return 'format';
  if (mediaCode === 4 || (error instanceof Error && error.name === 'NotSupportedError')) return 'unavailable';
  return 'unknown';
}

export function videoIssue(code: number, online = navigator.onLine): PlaybackIssue {
  if (!online) return 'offline';
  if (code === 5) return 'format';
  return [2, 100, 101, 150].includes(code) ? 'unavailable' : 'player';
}

export function needsRepair(issue: PlaybackIssue | null) {
  return issue === 'unavailable' || issue === 'format' || issue === 'unknown';
}
