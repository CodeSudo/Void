import { useEffect, useMemo, useRef, useState } from 'react';
import { getName, getDesc, getImg } from '../domain/display';
import { trackKey, unavailable } from '../domain/tracks';
import { fold } from '../library/library';
import { indexPlaylist, playlistView } from '../library/playlistTools';
import type { Command } from '../player/useShortcuts';
import type { Track, Playlist } from '../domain/music';
import type { DeviceAudio } from '../offline/DeviceAudio';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';

interface Props {
  initial: 'all' | 'shortcuts';
  commands: Command[];
  playlists: Playlist[];
  likes: Track[];
  history: Track[];
  queue: Track[];
  audio: DeviceAudio;
  online: boolean;
  play(song: Track): void;
  open(list: Playlist): void;
  search(query: string): void;
  close(): void;
}
export function CommandPalette({
  initial,
  commands,
  playlists,
  likes,
  history,
  queue,
  audio,
  online,
  play,
  open,
  search,
  close,
}: Props) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [shortcuts, setShortcuts] = useState(initial === 'shortcuts');
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const includeSongs = Boolean(term && online && !shortcuts);
  const catalog = useMemo(() => {
    if (!includeSongs) return [];
    const seen = new Map<string, Track>();
    function add(song: Track) {
      const id = trackKey(song);
      if (!seen.has(id) && !unavailable(song)) seen.set(id, song);
    }
    history.forEach(add);
    likes.forEach(add);
    queue.forEach(add);
    playlists.forEach((list) => list.songs.forEach(add));
    return indexPlaylist([...seen.values()]);
  }, [queue, likes, history, playlists, includeSongs]);
  const songs = useMemo(() => playlistView(catalog, term, 'saved').slice(0, 7), [catalog, term]);
  const terms = fold(term).split(/\s+/);
  const matches = (label: string) => terms.every((t) => fold(label).includes(t));
  function showShortcuts(value: boolean) {
    setShortcuts(value);
    setQuery('');
    setCursor(0);
    input.current?.focus();
  }
  const results: (Command & { image?: string })[] = shortcuts
    ? commands.filter((cmd) => cmd.key && matches(cmd.label))
    : [
        ...playlists
          .filter((list) => term && matches(list.name))
          .slice(0, 5)
          .map((list) => ({
            label: list.name,
            image: getImg(list.image || list.songs[0]?.image),
            hint: 'Playlist',
            run: () => open(list),
          })),
        ...audio.files
          .filter((file) => term && matches(file.name))
          .slice(0, 4)
          .map((file) => ({ label: file.name, hint: 'Device', run: () => audio.play(file) })),
        ...songs.map(({ song }) => ({
          label: [getName(song), getDesc(song)].filter(Boolean).join(' · '),
          hint: 'Song',
          image: getImg(song.image),
          run: () => play(song),
        })),
        ...commands.filter((cmd) => matches(cmd.label)),
      ];
  if (!shortcuts && online && term) {
    results.push({ label: 'Search Void for “' + term + '”', run: () => search(term) });
  }
  const index = Math.min(cursor, results.length - 1);
  useEffect(() => {
    document.getElementById('command-' + index)?.scrollIntoView({ block: 'nearest' });
  }, [index, query, shortcuts]);
  function execute(i: number) {
    const action = results[i];
    if (action) {
      close();
      action.run();
    }
  }
  return (
    <Modal titleId="command-title" onClose={close}>
      <div className="command-heading">
        <h2 id="command-title">{shortcuts ? 'Keyboard shortcuts' : 'Quick commands'}</h2>
        <button
          className="key-help"
          aria-label={shortcuts ? 'All commands' : 'Keyboard shortcuts'}
          title={shortcuts ? 'All commands' : 'Keyboard shortcuts'}
          onClick={() => showShortcuts(!shortcuts)}
        >
          {shortcuts ? <Ic.search s={18} /> : '?'}
        </button>
        <button aria-label="Close commands" onClick={close}>
          <Ic.x />
        </button>
      </div>
      <input
        role="combobox"
        ref={input}
        aria-label={shortcuts ? 'Find a shortcut' : 'Find songs, playlists or actions'}
        placeholder={shortcuts ? 'Filter shortcuts' : 'Song, playlist or action'}
        data-autofocus
        aria-controls="quick-choices"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-activedescendant={index >= 0 ? 'command-' + index : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            showShortcuts(false);
            return;
          }
          if (!results.length) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            execute(index);
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setCursor((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
          }
        }}
      />
      <div id="quick-choices" role="listbox" aria-label="Results">
        {results.map((choice, i) => (
          <button
            key={i}
            type="button"
            role="option"
            id={'command-' + i}
            tabIndex={-1}
            aria-selected={index === i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execute(i)}
          >
            {choice.image && <img src={choice.image} alt="" />}
            <span>{choice.label}</span>
            {(choice.hint || choice.key) && <kbd>{choice.hint || choice.key?.toUpperCase()}</kbd>}
          </button>
        ))}
      </div>
      {!results.length && (
        <p role="status">{shortcuts ? 'No matching shortcuts.' : 'No matches. Connect to search the catalog.'}</p>
      )}
      {shortcuts && (
        <p className="command-hint">
          Ctrl K or ⌘ K opens all commands.{' '}
          {!commands.some((cmd) => cmd.key === ' ')
            ? 'Start a song for playback shortcuts.'
            : 'Swipe the mini player left or right to skip, or up to expand.'}
        </p>
      )}
      <p className="command-hint">↑ ↓ to navigate · Enter to select · Esc to close</p>
    </Modal>
  );
}
