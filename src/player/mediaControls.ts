export interface Transport {
  playing: boolean;
  toggle(): void;
  next(): void;
  previous(): void;
}

// Native play/pause events express a desired state. Duplicate events must be harmless.
export function transportActions(player: Transport) {
  return {
    play: () => {
      if (!player.playing) player.toggle();
    },
    pause: () => {
      if (player.playing) player.toggle();
    },
    nexttrack: player.next,
    previoustrack: player.previous,
  };
}
