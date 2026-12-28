import { isProvider, type Track, type Provider } from '../domain/music';
import type { ImportList, Match } from './spotifyPlaylist';
import { useEffect, useRef, useState } from 'react';
import { APIs } from '../catalog/api';
import { credit } from '../domain/tracks';
import Modal from '../ui/Modal';
import { parseSpotify, matchNames } from './spotifyPlaylist';

export default function SpotifyImport({
  close,
  save,
}: {
  close(): void;
  save(name: string, tracks: Track[]): Promise<void>;
}) {
  const [lists, setLists] = useState<ImportList[]>([]);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState<Provider>('saavn');
  const [progress, setProgress] = useState<number | null>(null);
  const [review, setReview] = useState<Match[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const reading = useRef(0);
  const selected = lists[index];
  const songCount = (n: number) => n + (n === 1 ? ' song' : ' songs');
  const matches = review?.flatMap((row) => row.choices[row.selected] || []) || [];
  useEffect(() => () => pending.current?.abort(), []);

  function choose(all: ImportList[], i: number) {
    setLists(all);
    setIndex(i);
    setName(all[i]?.name || '');
    setReview(null);
    setError('');
  }

  async function read(file?: File) {
    const current = ++reading.current;
    choose([], 0);
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a playlist file smaller than 20 MB.');
      const source = await file.text();
      if (current === reading.current) choose(parseSpotify(source, file.name), 0);
    } catch (e) {
      if (current === reading.current) setError(e instanceof Error ? e.message : 'Couldn’t read that file.');
    }
  }

  async function match() {
    const request = new AbortController();
    pending.current = request;
    setError('');
    setProgress(0);
    setReview(null);
    const rows = await matchNames(
      selected.songs,
      async (q, signal) => {
        const search = new AbortController();
        const stop = () => search.abort();
        const timer = setTimeout(stop, 12000);
        signal.addEventListener('abort', stop, { once: true });
        try {
          return await APIs[provider].search(q, search.signal);
        } finally {
          clearTimeout(timer);
          signal.removeEventListener('abort', stop);
        }
      },
      request.signal,
      setProgress,
    );
    if (!request.signal.aborted) {
      setReview(rows);
      setProgress(null);
    }
  }

  async function submit() {
    if (saving || !name.trim() || !matches.length) return;
    setSaving(true);
    try {
      await save(name.trim(), matches);
      close();
    } catch {
      setSaving(false);
      setError('Couldn’t save this playlist. Check your connection and try again.');
    }
  }

  return (
    <Modal titleId="spotify-title" onClose={() => !saving && close()}>
      <div className="spotify-import">
        <h2 id="spotify-title">Import from Spotify</h2>
        <p>Choose Playlist1.json from your Spotify account data or a CSV with track and artist names.</p>
        <label>
          Playlist export
          <input
            type="file"
            accept=".json,.csv,application/json,text/csv"
            disabled={progress !== null || saving}
            onChange={(e) => read(e.target.files?.[0])}
          />
        </label>
        {selected && (
          <>
            {lists.length > 1 && (
              <label>
                Playlist or part
                <select
                  value={index}
                  disabled={progress !== null || saving}
                  onChange={(e) => choose(lists, Number(e.target.value))}
                >
                  {lists.map((list, i) => (
                    <option key={i} value={i}>
                      {list.name} ({list.songs.length})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Save as
              <input value={name} disabled={saving} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Match songs on
              <select
                value={provider}
                disabled={progress !== null || saving}
                onChange={(e) => {
                  if (isProvider(e.target.value)) setProvider(e.target.value);
                  setReview(null);
                }}
              >
                {(['saavn', 'youtube', 'itunes'] as const).map((p) => (
                  <option key={p} value={p}>
                    {APIs[p].name}
                    {p === 'itunes' ? ' · previews' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className="sub">
              Matching sends only song titles and artists to the search service. The file stays on this device.
              {selected.skipped > 0 && ' Skipped ' + selected.skipped + ' unsupported entries.'}
            </p>
            {progress === null ? (
              <button className="btn" disabled={saving} onClick={match}>
                {review ? 'Match again' : 'Match ' + songCount(selected.songs.length)}
              </button>
            ) : (
              <div role="status">
                Matching {progress} of {selected.songs.length}
                <progress max={selected.songs.length} value={progress} />
              </div>
            )}
          </>
        )}
        {review && (
          <>
            <p role="status">
              <b>
                {matches.length} of {review.length} selected.
              </b>{' '}
              Review matches before saving.
            </p>
            <div className="import-results">
              {review.map((row, i) => (
                <label key={i}>
                  <span>
                    {i + 1}. {row.title} · {row.artist}
                  </span>
                  <select
                    value={row.selected}
                    disabled={!row.choices.length || saving}
                    onChange={(e) =>
                      setReview(review.map((r, j) => (j === i ? { ...r, selected: Number(e.target.value) } : r)))
                    }
                  >
                    <option value="-1">
                      {row.failed ? 'Search failed' : row.choices.length ? 'Skip this song' : 'No match'}
                    </option>
                    {row.choices.map((song, j) => (
                      <option key={j} value={j}>
                        {song.name} · {credit(song)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="acts">
          <button className="btn" disabled={saving} onClick={close}>
            Cancel
          </button>
          {review && (
            <button className="btn pri" disabled={!name.trim() || !matches.length || saving} onClick={submit}>
              {saving ? 'Saving…' : 'Save ' + songCount(matches.length)}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
