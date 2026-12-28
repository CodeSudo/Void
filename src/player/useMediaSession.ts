import { useEffect, useRef } from 'react';
import { getImg, getName, getDesc } from '../domain/display';
import type { Track } from '../domain/music';
import { transportActions, type Transport } from './mediaControls';

export function useMediaSession(track: Track | null, transport: Transport) {
  const latest = useRef(transport);
  latest.current = transport;
  useEffect(() => {
    if (!track || !navigator.mediaSession || typeof MediaMetadata === 'undefined') return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title: getName(track),
      artist: getDesc(track),
      artwork: [{ src: getImg(track.image), sizes: '512x512', type: 'image/jpeg' }],
    });
    return () => {
      session.metadata = null;
    };
  }, [track]);
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!track || !session) return;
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
  }, [track]);
}
