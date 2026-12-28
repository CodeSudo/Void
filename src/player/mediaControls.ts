export interface Transport {
  playing: boolean;
  requestPlayback(playing: boolean): void;
  next(): void;
  previous(): void;
}

// Native play/pause events express a desired state. Duplicate events must be harmless.
export function transportActions(player: Transport) {
  return {
    play: () => {
      if (!player.playing) player.requestPlayback(true);
    },
    pause: () => {
      if (player.playing) player.requestPlayback(false);
    },
    nexttrack: player.next,
    previoustrack: player.previous,
  };
}
