import { useEffect, useMemo, useState } from 'react';
import { getName, getDesc } from '../domain/display';
import { trackKey, unavailable } from '../domain/tracks';
import { fold } from '../library/library';
import { indexPlaylist, playlistView } from '../library/playlistTools';
import type { Command } from '../player/useShortcuts';
import { searchOptions } from '../catalog/api';
import type { SearchSource } from '../catalog/searchSources';
import type { Track, Playlist } from '../domain/music';
import type { DeviceAudio } from '../offline/DeviceAudio';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';

interface Props {
  commands: Command[];
  playlists: Playlist[];
  likes: Track[];
  history: Track[];
  queue: Track[];
  audio: DeviceAudio;
  online: boolean;
  play(song: Track): void;
  open(list: Playlist): void;
  search(query: string, source: SearchSource): void;
  close(): void;
}
export function CommandPalette({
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
  const catalog = useMemo(() => {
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
  }, [queue, likes, history, playlists]);
  const term = query.trim();
  const songs = useMemo(
    () => (term && online ? playlistView(catalog, term, 'saved').slice(0, 7) : []),
    [catalog, term, online],
  );
  const terms = fold(term).split(/\s+/);
  const matches = (label: string) => terms.every((t) => fold(label).includes(t));
  const results: Command[] = [
    ...playlists
      .filter((list) => term && matches(list.name))
      .slice(0, 5)
      .map((list) => ({ label: list.name, hint: 'Playlist', run: () => open(list) })),
    ...audio.files
      .filter((file) => term && matches(file.name))
      .slice(0, 4)
      .map((file) => ({ label: file.name, hint: 'Device', run: () => audio.play(file) })),
    ...songs.map(({ song }) => ({
      label: [getName(song), getDesc(song)].filter(Boolean).join(' · '),
      hint: song.source === 'youtube' ? 'YouTube' : 'JioSaavn',
      run: () => play(song),
    })),
    ...commands.filter((cmd) => matches(cmd.label)),
  ];
  if (online && term) {
    for (const { id, name } of searchOptions) {
      const scope = id === 'all' ? 'all sources' : name;
      results.push({ label: 'Search ' + scope + ' for “' + term + '”', run: () => search(term, id) });
    }
  }
  const index = Math.min(cursor, results.length - 1);
  useEffect(() => {
    document.getElementById('command-' + index)?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);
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
        <h2 id="command-title">Quick commands</h2>
        <button aria-label="Close commands" onClick={close}>
          <Ic.x />
        </button>
      </div>
      <input
        role="combobox"
        aria-label="Find songs, playlists or actions"
        placeholder="Song, playlist or action"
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
          if (e.nativeEvent.isComposing || !results.length) return;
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
            <span>{choice.label}</span>
            {(choice.hint || choice.key) && <kbd>{choice.hint || choice.key?.toUpperCase()}</kbd>}
          </button>
        ))}
      </div>
      {!results.length && <p role="status">No matches. Connect to search the catalogs.</p>}
      <p className="command-hint">↑ ↓ to navigate · Enter to select · Esc to close</p>
    </Modal>
  );
}
