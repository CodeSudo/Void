import { useState, useEffect, useMemo } from 'react';
import type { Account } from '../account/useAccountLibrary';
import type { Player } from '../player/usePlayer';
import type { TrackRow } from './TrackRow';
import { getName } from '../domain/display';
import { unavailable } from '../domain/tracks';
import { Ic } from '../ui/icons';
import { usePages } from '../ui/usePages';
import Modal from '../ui/Modal';
import { cutoff, dateValue, filterPlays, type Listen } from './playHistory';

type Props = { account: Account; player: Player; row: TrackRow };
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });
const timeFmt = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
function dayName(at: number, today: number) {
  if (!at) return 'Earlier · Date unavailable';
  if (dateValue(at) === dateValue(today)) return 'Today';
  if (dateValue(at) === dateValue(cutoff(today, 2))) return 'Yesterday';
  return dateFmt.format(at);
}
export function HistoryPage({ account, player, row }: Props) {
  const { events, loadArchive, remove, pending, syncing, error } = account.listening;
  useEffect(() => loadArchive(true), [loadArchive]);
  const online = account.device.online;
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [target, setTarget] = useState<Listen>();
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState('all');
  const now = Date.now();
  const start = range === 'custom' ? from : range === 'all' ? '' : dateValue(cutoff(now, Number(range)));
  const end = range === 'custom' ? to : range === 'all' ? '' : dateValue(now);
  const invalid = !!(start && end && start > end);
  const results = useMemo(() => filterPlays(events, query, start, end), [events, query, start, end]);
  const songs = useMemo(() => results.map((event) => event.song), [results]);
  const page = usePages(results.length, 'Listening history', 40);
  const clear = () => {
    setQuery('');
    setRange('all');
    setFrom('');
    setTo('');
    page.show(0);
  };
  return (
    <section className="listen-history">
      <div className="history-heading">
        <div>
          <h2>Listening history</h2>
          <p role="status">
            {syncing
              ? 'Loading history…'
              : results.length.toLocaleString() + (results.length === 1 ? ' play' : ' plays')}
          </p>
        </div>
        <button
          className="btn pri"
          disabled={!online || !songs.some((s) => !unavailable(s))}
          onClick={() =>
            player.playSong(
              songs.filter((s) => !unavailable(s)),
              0,
              { order: 'sequential' },
            )
          }
        >
          <Ic.play s={16} />
          {query || range !== 'all' ? 'Play matches' : 'Play all'}
        </button>
      </div>
      <div className="history-tools">
        <div className="library-filter">
          <Ic.search s={18} />
          <input
            type="search"
            placeholder="Song, artist or album"
            aria-label="Search listening history"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              page.show(0);
            }}
          />
        </div>
        <select
          aria-label="History dates"
          value={range}
          onChange={(e) => {
            setRange(e.target.value);
            page.show(0);
          }}
        >
          <option value="all">All time</option>
          <option value="1">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="custom">Choose dates</option>
        </select>
      </div>
      {range === 'custom' && (
        <div className="history-dates">
          <label>
            From
            <input
              type="date"
              value={from}
              max={to || dateValue(now)}
              onChange={(e) => {
                setFrom(e.target.value);
                page.show(0);
              }}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={to}
              min={from}
              max={dateValue(now)}
              onChange={(e) => {
                setTo(e.target.value);
                page.show(0);
              }}
            />
          </label>
        </div>
      )}
      {invalid && (
        <p role="alert" className="hint">
          Choose a start date on or before the end date.
        </p>
      )}
      {!online ? (
        <p className="hint">
          Showing history available on this device. Connect to see every play or remove an entry.
        </p>
      ) : (
        error && (
          <p className="hint" role="alert">
            History sync is unavailable. Recent plays will retry when you reconnect.
          </p>
        )
      )}
      {page.controls}
      <div className="history-entries">
        {results.slice(page.start, page.end).map((event, i) => {
          const { song, at, id } = event;
          const index = page.start + i;
          const day = dayName(at, now);
          return (
            <div key={id}>
              {(!i || dayName(results[index - 1].at, now) !== day) && <h3>{day}</h3>}
              <div className="history-entry">
                {row(song, index, songs, { label: at ? timeFmt.format(at) : undefined, occurrence: true })}
                <button
                  className="history-delete"
                  disabled={!online || pending.some((e) => e.id === id)}
                  aria-label={'Remove ' + getName(song) + ' from history'}
                  title="Remove this play"
                  onClick={() => setTarget(event)}
                >
                  <Ic.trash s={17} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {!syncing && !results.length && !invalid && (
        <p className="empty">
          {range !== 'all' || query ? (
            <>
              No plays match these filters.{' '}
              <button className="link-btn" onClick={clear}>
                Clear filters
              </button>
            </>
          ) : (
            'Songs you play will appear here. Private listening stays out of your history.'
          )}
        </p>
      )}
      {target && (
        <Modal titleId="remove-play" onClose={() => !busy && setTarget(undefined)}>
          <h2 id="remove-play">Remove this play?</h2>
          <p className="sub">
            {getName(target.song)}
            {target.at ? ' · ' + new Date(target.at).toLocaleString() : ''}
          </p>
          <p className="hint">
            This changes your history and future mixes. Your library, other plays and recap totals stay the same.
          </p>
          <div className="acts">
            <button className="btn" disabled={busy} onClick={() => setTarget(undefined)}>
              Cancel
            </button>
            <button
              className="btn danger"
              disabled={busy || !online}
              onClick={async () => {
                setBusy(true);
                await remove(target);
                setBusy(false);
                setTarget(undefined);
              }}
            >
              Remove play
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
