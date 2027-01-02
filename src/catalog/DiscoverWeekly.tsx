import { useEffect, useRef, useState } from 'react';
import { explain } from '../library/picks';
import { artistName } from './versions';
import { type Account } from '../account/useAccountLibrary';
import { type Personal } from '../library/usePersonal';
import { readSetting, writeSetting } from '../library/library';
import { trackKey } from '../domain/tracks';
import { firstArtistName } from '../domain/userdata';
import { type Selection } from './useSelection';
import { type HomeFeed } from './useHomeFeed';
import { discoveryQueries, monday, weeklySongs } from './weekly';
import { APIs, API_BASE, fetchJson } from './api';
import { catalogList } from './catalog';
import { Ic } from '../ui/icons';

interface Props {
  uid: string;
  account: Account;
  personal: Personal;
  feed: HomeFeed;
  privateMode: boolean;
  selection: Selection;
}
function lastMix(key: string, week: string) {
  try {
    const value = JSON.parse(readSetting(key) || 'null');
    const strings = (items: unknown, limit: number): string[] =>
      Array.isArray(items) ? items.slice(0, limit).filter((item) => typeof item === 'string') : [];
    if (value?.week === week) return { ids: strings(value.ids, 30), queries: strings(value.queries, 4) };
  } catch {
    /* No usable previous picks. */
  }
}
export default function DiscoverWeekly({ uid, account, personal, feed, selection, privateMode }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController>();
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
    },
    [],
  );
  const load = async () => {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError('');
    const week = monday(new Date());
    const seed = uid + week;
    const key = 'void_weekly_' + uid;
    const previous = privateMode ? undefined : lastMix(key, week);
    const taste = [...account.history, ...account.likedSongs.slice(-60)].filter(personal.recommendable);
    const artists = [
      ...account.followed.filter(personal.artistAllowed).map((a) => a.name),
      ...taste.map(firstArtistName),
    ];
    const queries = discoveryQueries(artists, feed.langs, seed, previous?.queries);
    try {
      const rows = await Promise.all(
        queries.map(async (q) => {
          const body = await fetchJson(
            API_BASE + '/search/songs?query=' + encodeURIComponent(q) + '&limit=30',
            7000,
            request.signal,
          );
          return catalogList(body.data?.results);
        }),
      );
      if (request.signal.aborted) return;
      let pool = [...rows.flat(), ...feed.homeData.trending].filter(personal.recommendable);
      const known = [...account.history, ...account.likedSongs, ...account.userPlaylists.flatMap((p) => p.songs)];
      const make = () => weeklySongs(pool, known, artists, feed.langs, seed, previous?.ids);
      let songs = make();
      if ((songs.length < 30 || previous?.ids.some((id) => id.startsWith('youtube:'))) && APIs.youtube.apiBase) {
        const deadline = setTimeout(() => request.abort(), 6000);
        try {
          const extras = await APIs.youtube.search(queries[0], request.signal);
          pool = pool.concat(extras.filter(personal.recommendable));
          songs = make();
        } catch {
          /* Keep results from the other catalog. */
        } finally {
          clearTimeout(deadline);
        }
      }
      if (pending.current !== request) return;
      if (!songs.length) {
        setError('No new tracks found. Try again or change your music languages.');
        return;
      }
      if (!privateMode) writeSetting(key, JSON.stringify({ week, queries, ids: songs.map(trackKey) }));
      const favorites = new Set(artists.map(artistName).filter(Boolean));
      selection.openLocal({
        id: 'weekly-' + week,
        name: 'Discover Weekly',
        mix: true,
        songs: songs.map((song) => {
          const artist = firstArtistName(song);
          return explain(
            song,
            'Discover Weekly',
            favorites.has(artistName(artist))
              ? 'This track features ' + artist + ', an artist you follow, like or play.'
              : feed.langs.includes(song.language?.toLowerCase() ?? '')
                ? 'This matches one of your music languages, ' + song.language + '.'
                : 'A catalog discovery selected for this week’s mix.',
          );
        }),
        image: songs[0].image,
        description: 'Your picks for the week · Refreshes Monday',
      });
    } catch {
      if (pending.current === request) setError('Couldn’t build your weekly mix. Try again.');
    } finally {
      if (pending.current === request) {
        pending.current = undefined;
        setBusy(false);
      }
    }
  };
  return (
    <div>
      <button className="weekly" onClick={load} disabled={busy || !account.device.online} aria-busy={busy}>
        <span className="weekly-art" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span>
          <b>Discover Weekly</b>
          <small>
            {busy
              ? 'Finding your picks…'
              : account.device.online
                ? 'New picks every Monday'
                : 'Connect to discover music'}
          </small>
        </span>
        <Ic.back s={21} />
      </button>
      {error && (
        <p className="hint" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
