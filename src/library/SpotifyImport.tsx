import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { providers, isProvider, type Provider } from '../domain/music';
import { APIs } from '../catalog/api';
import { credit } from '../domain/tracks';
import Modal from '../ui/Modal';
import { usePages } from '../ui/usePages';
import { MAX_IMPORT, parseSpotify, type ImportList } from './spotifyPlaylist';
import { SKIP, UNMATCHED, type ImportJob, type ImportSource, type summary } from './importJob';
import { useSpotifyImport, type SaveImport } from './useSpotifyImport';

const hasYouTube = Boolean(APIs.youtube.apiBase);
const count = (n: number) => n.toLocaleString('en-US') + (n === 1 ? ' song' : ' songs');

function Catalog({
  provider,
  change,
  label,
}: {
  provider: ImportSource;
  change(p: ImportSource): void;
  label: string;
}) {
  return (
    <label>
      {label}
      <select
        value={provider}
        onChange={(e) => {
          if (e.target.value === 'auto' || isProvider(e.target.value)) change(e.target.value);
        }}
      >
        <option value="auto" disabled={!hasYouTube}>
          JioSaavn, then YouTube
        </option>
        {providers.map((p) => (
          <option key={p} value={p} disabled={p === 'youtube' && !hasYouTube}>
            {APIs[p].name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PickExport({ close, start }: { close(): void; start(list: ImportList, provider: ImportSource): void }) {
  const [lists, setLists] = useState<ImportList[]>([]);
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState<ImportSource>(hasYouTube ? 'auto' : 'saavn');
  const [error, setError] = useState('');
  const reading = useRef(0);
  const selected = lists[index];

  function choose(all: ImportList[], i: number) {
    setLists(all);
    setIndex(i);
    setName(all[i]?.name || '');
    setError('');
  }
  async function read(file?: File) {
    const current = ++reading.current;
    choose([], 0);
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a playlist file of 20 MB or less.');
      const source = await file.text();
      if (current === reading.current) choose(parseSpotify(source, file.name), 0);
    } catch (e) {
      if (current === reading.current) setError(e instanceof Error ? e.message : 'Couldn’t read that file.');
    }
  }

  return (
    <>
      <p>Choose Playlist1.json from your Spotify account data or a CSV with track and artist names.</p>
      <label>
        Playlist export
        <input
          type="file"
          accept=".json,.csv,application/json,text/csv"
          onChange={(e) => read(e.target.files?.[0])}
        />
      </label>
      <p className="sub">Up to 10,000 songs per playlist · 20 MB per file</p>
      {selected && (
        <>
          {lists.length > 1 && (
            <label>
              Playlist
              <select value={index} onChange={(e) => choose(lists, Number(e.target.value))}>
                {lists.map((list, i) => (
                  <option key={i} value={i}>
                    {list.name} ({list.songs.length})
                  </option>
                ))}
              </select>
            </label>
          )}
          {selected.songs.length > MAX_IMPORT ? (
            <p role="alert">
              This playlist has {count(selected.songs.length)}. Choose up to 10,000 songs to continue.
            </p>
          ) : (
            <>
              <label>
                Save as
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <Catalog provider={provider} change={setProvider} label="Match songs on" />
              {!hasYouTube && (
                <p className="sub">
                  YouTube fallback is unavailable on this deployment. Only JioSaavn will be searched.
                </p>
              )}
              <p className="sub">
                {provider === 'auto' && 'Void tries YouTube when JioSaavn has no playable match. '}Only titles and
                artists go to the selected services. Your file stays on this device.
                {selected.skipped > 0 && ' Skipped ' + selected.skipped + ' unsupported entries.'}
              </p>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="acts">
        <button className="btn" onClick={close}>
          Cancel
        </button>
        {selected && selected.songs.length <= MAX_IMPORT && (
          <button
            className="btn pri"
            disabled={!name.trim()}
            onClick={() => start({ ...selected, name: name.trim() }, provider)}
          >
            Match {count(selected.songs.length)}
          </button>
        )}
      </div>
    </>
  );
}

function Review({
  job,
  results,
  actions,
}: {
  job: ImportJob;
  results: ReturnType<typeof summary>;
  actions: ReturnType<typeof useSpotifyImport>;
}) {
  const [provider, setProvider] = useState(job.plan.provider);
  const [view, setView] = useState<Provider | 'unmatched' | 'all'>('all');
  const { unmatched, selected, failed, duplicates, sources } = results;
  const { plan, rows } = job;
  const indexes = view === 'all' ? null : view === 'unmatched' ? unmatched : sources[view].indexes;
  const filter = indexes?.length ? view : 'all';
  const page = usePages(indexes?.length || rows.length, 'Review songs', 25);
  function switchView(next: typeof view) {
    setView(next === filter ? 'all' : next);
    page.show(0);
  }
  return (
    <>
      <div className="import-summary">
        <p role="status">
          <b>{count(selected.length)} selected</b> · {unmatched.length} unmatched
          {failed > 0 && ' (' + failed + ' searches failed)'}
        </p>
        <div className="import-sources" role="group" aria-label="Filter by source">
          {providers.map((source) => (
            <button
              type="button"
              key={source}
              aria-pressed={filter === source}
              disabled={!sources[source].count}
              onClick={() => switchView(source)}
            >
              {sources[source].count} {APIs[source].name}
            </button>
          ))}
        </div>
      </div>
      {duplicates > 0 && (
        <label className="group-toggle">
          <input
            type="checkbox"
            checked={plan.keepRepeats}
            onChange={(e) => actions.updatePlan({ keepRepeats: e.target.checked })}
          />
          Keep {duplicates} repeated {duplicates === 1 ? 'song' : 'songs'}
        </label>
      )}
      {unmatched.length > 0 && (
        <div className="import-retry">
          <Catalog provider={provider} change={setProvider} label="Search again on" />
          <button className="btn" onClick={() => actions.retry(provider)}>
            Retry unmatched ({unmatched.length})
          </button>
        </div>
      )}
      <div className="import-filter">
        <b>
          {filter === 'all'
            ? 'Review matches'
            : filter === 'unmatched'
              ? 'Unmatched songs'
              : APIs[filter].name + ' matches'}
        </b>
        {(filter !== 'all' || unmatched.length > 0) && (
          <button className="link-btn" onClick={() => switchView(filter === 'all' ? 'unmatched' : 'all')}>
            {filter === 'all' ? 'Show unmatched' : 'Show all'}
          </button>
        )}
      </div>
      {page.controls}
      <div className="import-results" key={String(filter) + page.start}>
        {Array.from({ length: page.end - page.start }, (_, n) => {
          const index = indexes?.[page.start + n] ?? page.start + n;
          const row = rows[index];
          if (!row) return null;
          const song = plan.songs[index];
          return (
            <label key={index}>
              <span>
                {index + 1}. {song.title} · {song.artist}
              </span>
              <select value={row.selected} onChange={(e) => actions.choose(index, Number(e.target.value))}>
                <option value={UNMATCHED}>{row.failed ? 'Search failed' : 'Unmatched'} · retry</option>
                <option value={SKIP}>Skip this song</option>
                {row.choices.map((choice, i) => (
                  <option key={i} value={i}>
                    {APIs[choice.source || 'saavn'].name} · {choice.name} · {credit(choice)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
    </>
  );
}

interface Props {
  uid: string;
  visible: boolean;
  open(): void;
  close(): void;
  save: SaveImport;
}
export default function SpotifyImport({ uid, visible, open, close, save }: Props) {
  const actions = useSpotifyImport(uid);
  const { job, results, error, temporary, status, saved } = actions;
  const running = status === 'running' || status === 'pausing';
  const saving = status === 'saving';
  const left = running ? actions.remaining : results?.pending.length || 0;
  const total = job?.rows.length || 0;
  const paused = !running && left > 0;
  const message = saving
    ? 'Saving · ' + saved + '%'
    : running || paused
      ? (paused ? 'Paused' : job?.plan.attempt === 1 ? 'Matching' : 'Retrying') +
        ' · ' +
        (total - left) +
        ' of ' +
        total
      : 'Ready to review';
  if (!visible)
    return (
      job && (
        <div className="session-bar import-bar">
          <span>Spotify import · {message}</span>
          <button className="link-btn" onClick={open}>
            {paused ? 'Resume import' : 'View import'}
          </button>
        </div>
      )
    );
  return createPortal(
    <Modal titleId="spotify-title" onClose={close}>
      <div className="spotify-import">
        <div className="import-heading">
          <h2 id="spotify-title">Import from Spotify</h2>
          {job && (
            <button className="link-btn" onClick={close}>
              Minimize
            </button>
          )}
        </div>
        {status === 'loading' ? (
          <p role="status">Checking for a saved import…</p>
        ) : !job || !results ? (
          <PickExport close={close} start={actions.start} />
        ) : (
          <>
            <p className="import-title">
              {job.plan.name} · {count(job.plan.order.length)}
            </p>
            {saving || running || paused ? (
              <>
                <div role="status">
                  {message}
                  <progress
                    aria-label={saving ? 'Saving playlist' : 'Matching songs'}
                    max={saving ? 100 : total}
                    value={saving ? saved : total - left}
                  />
                </div>
                {!saving && (
                  <>
                    {job.plan.order.length > total && (
                      <p className="sub">
                        Repeated titles and artists are searched once. You can keep repeats when you review.
                      </p>
                    )}
                    <p className="sub">
                      Keep Void open to continue matching on{' '}
                      {job.plan.provider === 'auto' ? 'JioSaavn and YouTube' : APIs[job.plan.provider].name}. You
                      can browse while it runs.
                      {!temporary && ' Progress is saved on this device after each batch.'}
                    </p>
                  </>
                )}
              </>
            ) : (
              <Review job={job} results={results} actions={actions} />
            )}
            {error && <p role="alert">{error}</p>}
            {status !== 'saving' && (
              <div className="acts import-footer">
                {status === 'idle' && (
                  <button
                    className="btn danger"
                    onClick={() => {
                      if (window.confirm('Discard this import and its saved matches?')) void actions.clear();
                    }}
                  >
                    Discard
                  </button>
                )}
                {running && (
                  <button className="btn pri" disabled={status === 'pausing'} onClick={actions.pause}>
                    {status === 'pausing' ? 'Pausing…' : 'Pause'}
                  </button>
                )}
                {paused && (
                  <button className="btn pri" onClick={actions.resume}>
                    Resume
                  </button>
                )}
                {!running && !paused && !saving && (
                  <button
                    className="btn pri"
                    disabled={!results.selected.length}
                    onClick={() => actions.submit(save, close)}
                  >
                    Save {count(results.selected.length)}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {temporary && <p role="alert">Device storage is unavailable. Keep this tab open until you save.</p>}
      </div>
    </Modal>,
    document.body,
  );
}
