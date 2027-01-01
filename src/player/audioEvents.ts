interface PlaybackEvents {
  active(): boolean;
  progress(seconds: number, duration: number): void;
  buffering(value: boolean): void;
  playing(value: boolean): void;
  ended(): void;
  failed(): void;
}

// Preload, crossfade and the live stream exchange audio elements. Check ownership
// when each event arrives, including delayed events from a previous source.
export function watchAudio(element: HTMLAudioElement, events: PlaybackEvents) {
  const handlers = {
    timeupdate: () => {
      if (events.active() && !element.error) events.progress(element.currentTime, element.duration);
    },
    ended: () => {
      if (events.active() && element.ended) events.ended();
    },
    waiting: () => {
      if (events.active() && !element.paused) events.buffering(true);
    },
    canplay: () => {
      if (events.active()) events.buffering(false);
    },
    playing: () => {
      if (!events.active() || element.paused) return;
      events.buffering(false);
      events.playing(true);
    },
    pause: () => {
      // Native interruptions do not necessarily go through the app's controls.
      // A queued pause can also arrive after playback has already resumed.
      if (!events.active() || !element.paused || element.ended) return;
      events.buffering(false);
      events.playing(false);
    },
    error: () => {
      if (!events.active() || !element.getAttribute('src')) return;
      events.buffering(false);
      events.failed();
    },
  };
  for (const [name, handler] of Object.entries(handlers)) element.addEventListener(name, handler);
  return () => {
    for (const [name, handler] of Object.entries(handlers)) element.removeEventListener(name, handler);
  };
}
