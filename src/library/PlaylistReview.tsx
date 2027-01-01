import { useState, useEffect } from 'react';
import { APIs } from '../catalog/api';
import { sourceName } from '../catalog/labels';
import { getName, getDesc, getImg, formatTime } from '../domain/display';
import { type Playlist, type Track, type Provider } from '../domain/music';
import { playableTime, sameTrack, trackKey, unavailable } from '../domain/tracks';
import { trimSong } from '../domain/userdata';
import { usePages } from '../ui/usePages';
import Modal from '../ui/Modal';
import { candidates } from './importJob';
import { bestMatch } from './spotifyPlaylist';
import type { Entry } from './playlistTools';
import type { CollectionActions } from './useCollectionActions';

interface Props {
  list: Playlist;
  collection: CollectionActions;
  close(): void;
}

export function DuplicateReview({ list, rows, collection, close }: Props & { rows: Entry[] }) {
  const all = () => new Set(rows.map((row) => row.index));
  const [marked, setMarked] = useState(all);
  const page = usePages(rows.length, 'Duplicate entries', 25);
  const busy = collection.savingPlaylist;
  return (
    <Modal titleId="duplicates-title" onClose={() => !busy && close()}>
      <h2 id="duplicates-title">Review duplicates</h2>
      <p className="sub">
        The first copy of each song stays. Uncheck any repeats you want to keep. Numbers show positions in the
        saved playlist.
      </p>
      <div className="review-head">
        <b>
          {marked.size} of {rows.length} selected
        </b>
        <button
          className="link-btn"
          disabled={busy}
          onClick={() => setMarked(marked.size === rows.length ? new Set() : all())}
        >
          {marked.size === rows.length ? 'Clear all' : 'Select all'}
        </button>
      </div>
      {page.controls}
      <div className="list-review">
        {rows.slice(page.start, page.end).map(({ index, first, song }) => (
          <label key={index}>
            <input
              type="checkbox"
              disabled={busy}
              checked={marked.has(index)}
              onChange={() => {
                const next = new Set(marked);
                if (!next.delete(index)) next.add(index);
                setMarked(next);
              }}
            />
            <span>
              <b>
                #{index + 1} · {getName(song)}
              </b>
              <small>
                {getDesc(song)} · {sourceName(song)} · Keeping #{(first ?? 0) + 1}
              </small>
            </span>
          </label>
        ))}
      </div>
      <div className="acts">
        <button className="btn" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          className="btn danger"
          disabled={busy || !marked.size}
          onClick={async () => {
            if (await collection.applyEdits(list, new Map([...marked].map((i) => [i, null])))) close();
          }}
        >
          Remove {marked.size} {marked.size === 1 ? 'repeat' : 'repeats'}
        </button>
      </div>
    </Modal>
  );
}

export function RepairReview({ list, index, collection, close }: Props & { index: number }) {
  const original = list.songs[index];
  const [query, setQuery] = useState(() =>
    [getName(original), getDesc(original)].filter(Boolean).join(' ').slice(0, 200).trim(),
  );
  const [request, setRequest] = useState<{ query: string; provider: Provider | 'auto' }>({
    query,
    provider: 'auto',
  });
  const [choices, setChoices] = useState<Track[]>([]);
  const [selected, setSelected] = useState<Track | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = collection.savingPlaylist;
  useEffect(() => {
    const ctrl = new AbortController();
    async function search() {
      setLoading(true);
      setFailed(false);
      setChoices([]);
      setSelected(null);
      const found: Track[] = [];
      const providers: Provider[] = request.provider === 'auto' ? ['saavn', 'youtube'] : [request.provider];
      for (const provider of providers) {
        try {
          const matches = await candidates(
            provider,
            request.query,
            (source, term, signal) => APIs[source].search(term, signal),
            ctrl.signal,
          );
          if (ctrl.signal.aborted) return;
          const filtered = matches.filter(
            (s) =>
              !sameTrack(s, original) ||
              (s.source !== 'youtube' &&
                (unavailable(original) || JSON.stringify(s.downloadUrl) !== JSON.stringify(original.downloadUrl))),
          );
          const exact = bestMatch({ title: getName(original), artist: getDesc(original) }, filtered);
          if (exact > 0) filtered.unshift(...filtered.splice(exact, 1));
          found.push(...filtered.slice(0, 6));
          if (exact !== -1) break;
        } catch {
          if (ctrl.signal.aborted) return;
          setFailed(true);
        }
      }
      setChoices(found);
      setLoading(false);
    }
    void search();
    return () => ctrl.abort();
  }, [original, request]);

  return (
    <Modal titleId="repair-title" onClose={() => !busy && close()}>
      <h2 id="repair-title">Find replacement</h2>
      <p className="sub">
        #{index + 1} · {getName(original)} · {getDesc(original)} · {sourceName(original)}
      </p>
      <form
        className="repair-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim() && !busy) setRequest({ query: query.trim(), provider: request.provider });
        }}
      >
        <input
          aria-label="Replacement search"
          data-autofocus
          value={query}
          maxLength={200}
          disabled={busy}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="btn" disabled={busy || !query.trim()}>
          Search
        </button>
      </form>
      <div className="review-head" role="group" aria-label="Replacement source">
        {(['auto', 'saavn', 'youtube'] as const).map((provider) => (
          <button
            key={provider}
            className="chip"
            aria-pressed={provider === request.provider}
            disabled={busy || !query.trim()}
            onClick={() => setRequest({ provider, query: query.trim() })}
          >
            {provider === 'auto' ? 'Auto' : APIs[provider].name}
          </button>
        ))}
      </div>
      {loading ? (
        <p role="status">Looking for matches…</p>
      ) : (
        <>
          {failed && <p role="status">One or more sources didn’t respond. Try again or switch source.</p>}
          {!choices.length && !failed && <p role="status">No alternatives found. Try another title or artist.</p>}
          <div className="list-review">
            {choices.map((song, i) => (
              <label key={trackKey(song) + i}>
                <input
                  type="radio"
                  name="replacement"
                  checked={selected === song}
                  disabled={busy}
                  onChange={() => setSelected(song)}
                />
                <img src={getImg(song.image)} alt="" />
                <span>
                  <b>{getName(song)}</b>
                  <small>
                    {[
                      getDesc(song),
                      sourceName(song),
                      playableTime(song) ? formatTime(playableTime(song)) : '',
                      sameTrack(original, song) ? 'Refresh link' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="acts">
        <button className="btn" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button
          className="btn pri"
          disabled={busy || !selected || loading || query.trim() !== request.query}
          onClick={async () => {
            if (selected && (await collection.applyEdits(list, new Map([[index, trimSong(selected)]])))) close();
          }}
        >
          Replace song
        </button>
      </div>
    </Modal>
  );
}
