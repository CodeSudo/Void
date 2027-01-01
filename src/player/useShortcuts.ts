import type { DeviceAudio } from '../offline/DeviceAudio';
import { useEffect, useRef } from 'react';
import type { Player } from './usePlayer';

export function useShortcuts(player: Player, focusSearch: () => void, device: DeviceAudio) {
  const { currentSong, togglePlay, playSong, queue, qIndex, seekTo, progress, duration, toggleMute } = player;
  const handler = useRef<(event: KeyboardEvent) => void>(() => {});
  handler.current = (event) => {
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      target.isContentEditable ||
      ['INPUT', 'SELECT', 'TEXTAREA', 'AUDIO'].includes(target.tagName) ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      document.querySelector('.modal, .song-layer')
    )
      return;
    if (event.key === '/') {
      event.preventDefault();
      focusSearch();
      return;
    }
    if (device.current) {
      const { transport, audio } = device;
      const el = audio.current;
      if (event.code === 'Space' && !target.closest('button,a')) {
        event.preventDefault();
        transport.requestPlayback(!transport.playing);
      } else if (event.key === 'n') transport.next();
      else if (event.key === 'p') transport.previous();
      else if (el && event.key === 'm') el.muted = !el.muted;
      else if (el && event.key === 'ArrowLeft') el.currentTime = Math.max(0, el.currentTime - 10);
      else if (el && event.key === 'ArrowRight' && Number.isFinite(el.duration))
        el.currentTime = Math.min(el.duration, el.currentTime + 10);
      return;
    }
    if (!currentSong) return;
    if (event.code === 'Space' && !target.closest('button,a')) {
      event.preventDefault();
      togglePlay();
    } else if (event.key === 'ArrowRight') seekTo(Math.min(duration, progress + 10));
    else if (event.key === 'ArrowLeft') seekTo(Math.max(0, progress - 10));
    else if (event.key === 'n') playSong(queue, qIndex + 1);
    else if (event.key === 'p') playSong(queue, qIndex - 1);
    else if (event.key === 'm') toggleMute();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => handler.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
