import { ShelfRail } from '../ui/ShelfRail';
import { useEffect, useMemo, useState } from 'react';
import { getImg, getName, decode } from '../domain/display';
import type { Artist, Track } from '../domain/music';
import { calendarDay } from '../library/listening';
import type { Personal } from '../library/usePersonal';
import { Ic } from '../ui/icons';
import type { Player } from '../player/usePlayer';
import { APIs, API_BASE, MOODS } from './api';
import { fetchResults } from './catalog';
import { LANGS } from './useHomeFeed';
import type { Selection } from './useSelection';
import {
  defaultHome,
  moodSongs,
  recentReleases,
  releaseShelf,
  reorderHome,
  sectionNames,
  type Section,
  type Taste,
} from './personalize';
import { skeleton } from './Cards';

export function EditHome({ personal, done }: { personal: Personal; done(): void }) {
  const { home, setHome } = personal;
  const all = Object.keys(sectionNames) as Section[];
  return (
    <section className="home-editor" aria-label="Customize Home">
      <header>
        <h2>Customize Home</h2>
        <button className="link-btn" onClick={() => setHome(defaultHome)}>
          Reset
        </button>
      </header>
      <p>Choose and reorder sections for this account on this device. Explore stays the same.</p>
      {[...home, ...all.filter((id) => !home.includes(id))].map((id, index) => {
        const checked = home.includes(id);
        return (
          <div key={id}>
            <label>
              <input
                type="checkbox"
                checked={checked}
                disabled={checked && home.length === 1}
                onChange={() => setHome(checked ? home.filter((key) => key !== id) : [...home, id])}
              />
              {sectionNames[id]}
            </label>
            {checked &&
              ([-1, 1] as const).map((dir) => (
                <button
                  key={dir}
                  className={dir < 0 ? 'up' : ''}
                  disabled={index + dir < 0 || index + dir >= home.length}
                  aria-label={'Move ' + sectionNames[id] + (dir < 0 ? ' up' : ' down')}
                  onClick={() => setHome(reorderHome(home, id, dir))}
                >
                  <Ic.down s={18} />
                </button>
              ))}
          </div>
        );
      })}
      <button className="btn pri" onClick={done}>
        Done
      </button>
    </section>
  );
}

const cache = new Map<string, { at: number; data: unknown }>();
async function latest(artist: Artist, signal: AbortSignal) {
  const stored = cache.get(artist.id);
  if (stored && Date.now() - stored.at < 30 * 60 * 1000) return stored.data;
  const url =
    API_BASE +
    '/artists?id=' +
    encodeURIComponent(artist.id) +
    '&sortBy=latest&sortOrder=desc&songCount=20&albumCount=8';
  const body = await fetchResults<{ data?: unknown }>(url, { signal });
  if (!body.data) throw Error('Missing artist');
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(artist.id, { at: Date.now(), data: body.data });
  return body.data;
}

type Actions = { player: Player; selection: Selection; visible(song: Track): boolean };
export function Releases({ followed, player, selection, visible }: Actions & { followed: Artist[] }) {
  const [limit, setLimit] = useState(4);
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState<{ artist: Artist; data: unknown }[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!followed.length) return;
    const ctrl = new AbortController();
    let active = true;
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(() => ctrl.abort(), 12000);
    // Check four artists at a time. Previous batches reuse the catalog cache.
    const artists = followed.slice(-limit).reverse();
    async function load() {
      const found: typeof results = [];
      for (let start = 0; start < artists.length && !ctrl.signal.aborted; start += 4) {
        const batch = await Promise.allSettled(
          artists.slice(start, start + 4).map(async (artist) => ({
            artist,
            data: await latest(artist, ctrl.signal),
          })),
        );
        for (const result of batch) if (result.status === 'fulfilled') found.push(result.value);
      }
      clearTimeout(timer);
      if (active) {
        setResults(found);
        setFailed(found.length < artists.length);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [followed, limit, retry]);
  const day = calendarDay(new Date());
  const { list, songs } = useMemo(() => {
    const subscribed = new Set(followed.map((a) => a.id));
    const today = new Date();
    const list = releaseShelf(
      results
        .filter((r) => subscribed.has(r.artist.id))
        .flatMap(({ artist, data }) => recentReleases(data, artist, today)),
      visible,
    );
    return { list, songs: list.filter((x) => x.item.type === 'song').map((x) => x.item) };
  }, [followed, results, day, visible]);
  if (!followed.length) return null;
  return (
    <section className="shelf releases">
      <div className="home-section-title">
        <h2>New from artists you follow</h2>
        {limit < followed.length && (
          <button className="link-btn" disabled={loading} onClick={() => setLimit(limit + 4)}>
            Check more artists
          </button>
        )}
      </div>
      {loading && !list.length ? (
        skeleton(4)
      ) : list.length > 0 ? (
        <ShelfRail title="New from artists you follow">
          {list.map(({ item, artist, date }) => {
            const album = item.type === 'album';
            return (
              <button
                key={item.type + '-' + item.id}
                className="card"
                aria-label={(album ? 'Open album ' : 'Play ') + getName(item) + ' by ' + decode(artist.name)}
                onClick={() =>
                  album ? selection.handleCardClick(item, 'album') : player.playSong(songs, songs.indexOf(item))
                }
              >
                <span className="cover">
                  <img alt="" src={getImg(item.image || artist.image)} loading="lazy" />
                </span>
                <h3>{getName(item)}</h3>
                <p>{decode(artist.name)}</p>
                <small>
                  {album ? 'Album' : 'Song'} ·{' '}
                  {date.length === 4
                    ? date
                    : new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
                        day: 'numeric',
                        month: 'short',
                      })}
                </small>
              </button>
            );
          })}
        </ShelfRail>
      ) : (
        !failed && <p className="hint">No recent releases from the artists checked.</p>
      )}
      {failed && (
        <p className="hint" role="status">
          Some artists couldn’t be checked.{' '}
          <button className="link-btn" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
    </section>
  );
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
export function MoodMix({
  uid,
  langs,
  taste,
  player,
  selection,
  visible,
}: Actions & { uid: string; langs: string[]; taste: Taste }) {
  const [language, setLanguage] = useState(langs[0]);
  const [mood, setMood] = useState<(typeof MOODS)[number]>();
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [results, setResults] = useState<Track[]>([]);
  const [retry, setRetry] = useState(0);
  useEffect(() => setLanguage(langs[0]), [langs]);
  useEffect(() => {
    if (!mood) return;
    const ctrl = new AbortController();
    let active = true;
    setStatus('busy');
    setResults([]);
    const timer = setTimeout(() => ctrl.abort(), 10000);
    APIs.saavn
      .search(language + ' ' + mood.query, ctrl.signal)
      .then((songs) => {
        if (active) {
          setResults(songs);
          setStatus('done');
        }
      })
      .catch(() => {
        if (active) setStatus('error');
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [language, mood, retry]);
  const name = capitalize(language) + ' ' + (mood?.name || '') + ' mix';
  const seed = uid + calendarDay(new Date());
  const picks = useMemo(
    () =>
      mood && (status === 'done' || status === 'error')
        ? moodSongs(taste, results, language, mood.name, seed, visible)
        : [],
    [
      mood,
      status,
      results,
      language,
      seed,
      visible,
      taste.liked,
      taste.history,
      taste.playlists,
      taste.followed,
      taste.level,
    ],
  );
  return (
    <section className="shelf mood-builder">
      <div className="home-section-title">
        <h2>Mood mixes</h2>
        <select aria-label="Mix language" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {[...new Set([...langs, ...LANGS])].map((l) => (
            <option key={l} value={l}>
              {capitalize(l)}
            </option>
          ))}
        </select>
      </div>
      <div className="chips" aria-label="Choose a mood" role="group">
        {MOODS.map((m) => (
          <button
            key={m.id}
            className={'chip' + (mood === m ? ' on' : '')}
            style={{ '--c': m.color }}
            aria-pressed={mood === m}
            onClick={() => setMood(m)}
          >
            <i />
            {m.name}
          </button>
        ))}
      </div>
      {status === 'busy' && (
        <p role="status" className="hint">
          Finding songs in {capitalize(language)}…
        </p>
      )}
      {status === 'error' && (
        <p role="status" className="hint">
          Couldn’t reach the catalog.{' '}
          <button className="link-btn" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {status === 'done' && !picks.length && (
        <p className="hint" role="status">
          No matching songs in {capitalize(language)}. Try a different mood.
        </p>
      )}
      {picks.length > 0 && (
        <div className="mood-result">
          <button
            className="mix-open"
            onClick={() =>
              selection.openLocal({
                id: 'mood-' + language + '-' + mood?.id,
                name,
                mix: true,
                songs: picks,
                image: picks[0].image,
              })
            }
          >
            <img alt="" src={getImg(picks[0].image)} />
            <span className="meta">
              <b>{name}</b>
              <small>
                {picks.length} {picks.length === 1 ? 'song' : 'songs'} · View and save
              </small>
            </span>
          </button>
          <button className="pbtn" aria-label={'Play ' + name} onClick={() => player.playSong(picks, 0)}>
            <Ic.play s={17} />
          </button>
        </div>
      )}
      {mood && (
        <button
          className="link-btn"
          onClick={() => selection.handleCardClick({ ...mood, query: language + ' ' + mood.query }, 'mood')}
        >
          Browse {capitalize(language)} {mood.name.toLowerCase()} playlists
        </button>
      )}
    </section>
  );
}
