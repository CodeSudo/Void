import { useEffect, useRef, type HTMLAttributes } from 'react';
import { Ic } from '../ui/icons';
import { getName } from '../domain/display';
import { sameTrack, unavailable } from '../domain/tracks';
import { useActions, type SongTarget } from './useSongActions';
import type { Track } from '../domain/music';
import { readSong } from '../catalog/readSong';
import { songRef } from '../domain/invites';
import toast from 'react-hot-toast';

export function SongButton({ resolve, ...target }: SongTarget & { resolve?: boolean }) {
  const actions = useActions();
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), [target.song.id, target.song.source]);
  return (
    <button
      type="button"
      className="song-more"
      aria-label={'More options for ' + getName(target.song)}
      aria-haspopup="dialog"
      onClick={async (e) => {
        e.stopPropagation();
        const anchor = e.currentTarget.getBoundingClientRect();
        if (!resolve || target.song.downloadUrl?.length) return actions.open({ ...target, anchor });
        request.current?.abort();
        const data = new AbortController();
        request.current = data;
        const timer = setTimeout(() => data.abort(), 15000);
        const id = toast.loading('Loading song…');
        try {
          const song = await readSong(songRef(target.song), data.signal);
          if (!song) throw Error('unavailable');
          if (!data.signal.aborted) actions.open({ song, anchor });
        } catch {
          if (request.current === data) toast.error('Couldn’t load this song.');
        } finally {
          clearTimeout(timer);
          toast.dismiss(id);
        }
      }}
    >
      <Ic.more s={21} strokeWidth={3.5} />
    </button>
  );
}

export function SelectSong({ song }: { song: Track }) {
  const { selected, toggle } = useActions();
  if (!selected.length) return null;
  return (
    <input
      className="select-track"
      type="checkbox"
      aria-label={'Select ' + getName(song)}
      disabled={unavailable(song)}
      checked={selected.some((s) => sameTrack(s, song))}
      onChange={() => toggle(song)}
    />
  );
}

// Share one gesture handler across rows and cards. Leave normal clicks, text fields and scrolling alone.
export function useSongGestures(): HTMLAttributes<HTMLDivElement> {
  const hold = useRef<{ x: number; y: number; timer: number }>();
  const suppress = useRef(0);
  const cancel = () => {
    clearTimeout(hold.current?.timer);
    hold.current = undefined;
  };
  useEffect(() => cancel, []);
  const trigger = (target: EventTarget) =>
    target instanceof Element
      ? target.closest('[data-song]')?.querySelector<HTMLButtonElement>('.song-more')
      : null;
  return {
    onContextMenu(event) {
      const button = trigger(event.target);
      if (!button) return;
      event.preventDefault();
      cancel();
      if (Date.now() >= suppress.current) {
        button.focus({ preventScroll: true });
        button.click();
      }
    },
    onPointerDown(event) {
      cancel();
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      const button = trigger(event.target);
      if (!button) return;
      hold.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          if (!button.isConnected) return;
          button.focus({ preventScroll: true });
          button.click();
          suppress.current = Date.now() + 650;
        }, 520),
      };
    },
    onPointerMove(event) {
      if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 10)
        cancel();
    },
    onPointerCancel: cancel,
    onPointerUp: cancel,
    onScrollCapture: cancel,
    onClickCapture(event) {
      if (event.detail > 0 && Date.now() < suppress.current && trigger(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
