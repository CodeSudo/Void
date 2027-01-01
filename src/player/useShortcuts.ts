import { useEffect, useRef } from 'react';
import type { Player } from './usePlayer';

export function useShortcuts(player: Player, focusSearch: () => void, deviceActive = false) {
  const { currentSong, togglePlay, playSong, queue, qIndex, seekTo, progress, duration, toggleMute } = player;
  const handler = useRef<(event: KeyboardEvent) => void>(() => {});
  handler.current = (event) => {
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      target.isContentEditable ||
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) ||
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
    if (!currentSong || deviceActive) return;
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
