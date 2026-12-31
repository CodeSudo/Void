export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const SLEEP = [0, 15, 30, 60];

type Ref<T> = { current: T };
type PauseOptions = {
  audio: Pick<HTMLAudioElement, 'pause'>;
  alternate: Pick<HTMLAudioElement, 'pause'>;
  video: Pick<YT.Player, 'pauseVideo'> | null;
  following: boolean;
  fromRoom: boolean;
  detachGuest(): void;
};

// A manual pause or sleep timeout ends guest sync so the next heartbeat cannot restart playback.
export function pauseSources(options: PauseOptions) {
  if (options.following && !options.fromRoom) options.detachGuest();
  options.audio.pause();
  options.alternate.pause();
  options.video?.pauseVideo?.();
}

// A timer can outlive a queue or room change. Invoke the current controls without restarting the timer.
export function scheduleSleep(minutes: number, expire: Ref<() => void>) {
  const timer = setTimeout(() => expire.current(), minutes * 60000);
  return () => clearTimeout(timer);
}
