import { useEffect, useRef } from 'react';
import { getImg, getName, getDesc } from '../domain/display';
import type { Player } from './usePlayer';
import type { DeviceAudio } from '../offline/DeviceAudio';
import { transportActions, type Transport } from './mediaControls';

// One owner for headset and lock-screen controls. The paused catalog queue
// stays intact while a device file is active, and takes over again on close.
export function useMediaSession(player: Player, device: DeviceAudio) {
  const file = device.current;
  const track = file ? null : player.currentSong;
  const transport: Transport = file
    ? device.transport
    : {
        playing: player.isPlaying,
        requestPlayback: player.requestPlayback,
        previous: () => player.playSong(player.queue, player.qIndex - 1),
        next: () => player.playSong(player.queue, player.qIndex + 1),
      };
  const latest = useRef(transport);
  latest.current = transport;
  useEffect(() => {
    const title = file ? file.name : getName(track);
    document.title = track || file ? title + ' • Void' : 'Void Music';
    const session = navigator.mediaSession;
    if ((!track && !file) || !session || typeof MediaMetadata === 'undefined') return;
    session.metadata = new MediaMetadata(
      track
        ? {
            title,
            artist: getDesc(track),
            artwork: [{ src: getImg(track.image), sizes: '512x512', type: 'image/jpeg' }],
          }
        : { title, artist: 'On this device' },
    );
    return () => {
      session.metadata = null;
    };
  }, [track, file]);
  useEffect(() => {
    const session = navigator.mediaSession;
    if ((!track && !file) || !session) return;
    const handlers = transportActions({
      get playing() {
        return latest.current.playing;
      },
      requestPlayback: (playing) => latest.current.requestPlayback(playing),
      next: () => latest.current.next(),
      previous: () => latest.current.previous(),
    });
    const registered: MediaSessionAction[] = [];
    for (const action of Object.keys(handlers) as Array<keyof typeof handlers>) {
      try {
        session.setActionHandler(action, handlers[action]);
        registered.push(action);
      } catch {
        /* This browser does not offer this transport control. */
      }
    }
    return () => {
      for (const action of registered) session.setActionHandler(action, null);
    };
  }, [track, file]);
}
