import { createContext, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import type { Track } from '../domain/music';
import { sameTrack } from '../domain/tracks';
import { parseSong } from '../domain/invites';
import { readSong } from '../catalog/readSong';
export type SongTarget = {
  song: Track;
  playlistNote?: import('../library/PlaylistNote').NoteTarget;
  remove?: () => void;
  repair?: () => void;
  queue?: Track[];
  index?: number;
  anchor?: DOMRect;
  details?: boolean;
};

export function useSongActions() {
  const [target, open] = useState<SongTarget | null>(null);
  const [selected, setSelected] = useState<Track[]>([]);
  const toggle = (song: Track) =>
    setSelected((old) =>
      old.some((s) => sameTrack(song, s)) ? old.filter((s) => !sameTrack(song, s)) : [...old, song],
    );
  useEffect(() => {
    let pending: AbortController | undefined;
    const receive = async () => {
      pending?.abort();
      pending = undefined;
      const ref = parseSong(location.hash);
      if (!ref) return;
      const request = new AbortController();
      pending = request;
      const timer = setTimeout(() => request.abort(), 15000);
      try {
        const song = await readSong(ref, request.signal);
        if (pending !== request) return;
        if (!song) throw Error('unavailable');
        open({ song, details: true });
      } catch {
        if (pending === request) toast.error('This recording is unavailable.');
      } finally {
        clearTimeout(timer);
        if (pending === request) history.replaceState(null, '', location.pathname + location.search);
      }
    };
    receive();
    window.addEventListener('hashchange', receive);
    return () => {
      pending?.abort();
      pending = undefined;
      window.removeEventListener('hashchange', receive);
    };
  }, []);
  return { target, open, selected, setSelected, toggle };
}
export type Actions = ReturnType<typeof useSongActions>;
export const SongContext = createContext<Actions | null>(null);
export function useActions() {
  const value = useContext(SongContext);
  if (!value) throw new Error('Missing song controls');
  return value;
}
