import type { DeviceAudio } from '../offline/DeviceAudio';
import { useEffect, useRef } from 'react';
import type { Player } from './usePlayer';
import type { PlayerPanel } from './NowPlaying';
import { clamp } from './mini';

export type Command = { label: string; run: () => void; key?: string; hint?: string };

export function useShortcuts(
  player: Player,
  device: DeviceAudio,
  focusSearch: () => void,
  openPalette: (mode: 'all' | 'shortcuts') => void,
  openPanel: (p: PlayerPanel) => void,
) {
  const { currentSong, queue, qIndex, playSong, changeVol, volume, progress, duration, seekTo } = player;
  const { transport, audio, current } = device;
  const commands: Command[] = [{ label: 'Focus search', key: '/', run: focusSearch }];
  const seek = (step: number) => {
    const el = audio.current;
    if (current) {
      if (el && Number.isFinite(el.duration)) el.currentTime = clamp(el.currentTime + step, 0, el.duration);
    } else seekTo(clamp(progress + step, 0, duration));
  };
  const adjust = (step: number) => {
    if (current && audio.current) {
      const el = audio.current;
      el.volume = clamp(el.volume + step, 0, 1);
      if (el.volume > 0) el.muted = false;
    } else changeVol(clamp(volume + step, 0, 1));
  };
  if (current || currentSong) {
    commands.push(
      {
        key: ' ',
        hint: 'Space',
        label: 'Play or pause',
        run: () => (current ? transport.requestPlayback(!transport.playing) : player.togglePlay()),
      },
      { key: 'n', label: 'Next song', run: () => (current ? transport.next() : playSong(queue, qIndex + 1)) },
      {
        key: 'p',
        label: 'Previous song',
        run: () => (current ? transport.previous() : playSong(queue, qIndex - 1)),
      },
      {
        key: 'm',
        label: 'Mute or unmute',
        run: () => {
          const el = audio.current;
          if (current && el) el.muted = !el.muted;
          else player.toggleMute();
        },
      },
      { key: 'arrowup', hint: '↑', label: 'Volume up', run: () => adjust(0.05) },
      { key: 'arrowdown', hint: '↓', label: 'Volume down', run: () => adjust(-0.05) },
      { key: 'arrowleft', hint: '←', label: 'Back 10 seconds', run: () => seek(-10) },
      { key: 'arrowright', hint: '→', label: 'Forward 10 seconds', run: () => seek(10) },
    );
  }
  if (currentSong && !current) {
    commands.push(
      { key: 'q', label: 'Open queue', run: () => openPanel('queue') },
      { key: 'l', label: 'Fullscreen lyrics', run: () => openPanel('full') },
      { key: 's', label: 'Toggle shuffle', run: player.toggleShuffle },
      { key: 'r', label: 'Change repeat mode', run: player.toggleRepeat },
    );
  }
  const handler = useRef<(event: KeyboardEvent) => void>(() => {});
  handler.current = (event) => {
    const target = event.target;
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      (event.shiftKey && event.key !== '?') ||
      !(target instanceof HTMLElement) ||
      document.querySelector('.modal,.song-layer')
    )
      return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'k') {
        event.preventDefault();
        if (!event.repeat) openPalette('all');
      }
      return;
    }
    if (
      target.isContentEditable ||
      target.closest('input,select,textarea,audio,[role="slider"]') ||
      (key === ' ' && target.closest('button,a,summary'))
    )
      return;
    if (key === '?') {
      event.preventDefault();
      if (!event.repeat) openPalette('shortcuts');
      return;
    }
    const match = commands.find((command) => command.key === key);
    if (!match) return;
    event.preventDefault();
    if (!event.repeat || key.startsWith('arrow')) match.run();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => handler.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return commands;
}
