import { useEffect, useState, useMemo } from 'react';
import { type Track } from '../domain/music';
import { Ic } from '../ui/icons';
import type { Account } from '../account/useAccountLibrary';
import type { Selection } from '../catalog/useSelection';
import type { HomeFeed } from '../catalog/useHomeFeed';
import type { Player } from '../player/usePlayer';
import type { Personal } from './usePersonal';
import { daylist, periods, periodOf, personality, type Period } from './daylist';
import { onRepeat, rediscover, tastes } from './picks';
import { uniqueTracks } from './discovery';
import { TasteControl } from './TasteControl';
import { dateValue } from './playHistory';
import Modal from '../ui/Modal';

type Props = {
  account: Account;
  uid: string;
  selection: Selection;
  feed: HomeFeed;
  player: Player;
  personal: Personal;
};
function Sleeve({ kind }: { kind: string }) {
  return (
    <svg className="mix-sleeve" aria-hidden="true" viewBox="0 0 128 128" fill="none">
      {kind === 'repeat' ? (
        <g transform="rotate(-32 64 64)" stroke="currentColor" strokeWidth="7">
          {[0, 1, 2, 3].map((n) => (
            <rect
              key={n}
              x={9 + n * 11}
              y={19 + n * 11}
              width={110 - n * 22}
              height={90 - n * 22}
              rx={45 - n * 11}
            />
          ))}
          <circle cx="64" cy="64" r="7" fill="#fff189" stroke="none" />
        </g>
      ) : kind === 'rediscover' ? (
        <g>
          {Array.from({ length: 12 }, (_, i) => (
            <ellipse
              key={i}
              transform={'rotate(' + i * 30 + ' 64 64)'}
              fill={i % 2 ? '#df467b' : 'currentColor'}
              cx="64"
              cy="32"
              rx="10"
              ry="26"
            />
          ))}
          <circle cx="64" cy="64" r="22" fill="currentColor" />
          <circle cx="64" cy="64" r="10" fill="#ffc76f" />
        </g>
      ) : (
        <g>
          <circle cx="64" cy="60" r="36" fill="#fff4a0" />
          {kind === 'Evening' && <circle cx="79" cy="46" r="32" fill="#3d326e" />}
          {kind !== 'Evening' &&
            Array.from({ length: 11 }, (_, i) => (
              <path
                key={i}
                transform={'rotate(' + (i - 5) * 17 + ' 64 60)'}
                stroke="currentColor"
                strokeWidth="4"
                d="M64 7v10"
              />
            ))}
          <path d="M0 72q32 -18 64 0t64 0v56H0z" fill="currentColor" />
          {[0, 1, 2, 3].map((n) => (
            <path
              key={n}
              transform={'translate(0 ' + n * 11 + ')'}
              d="M0 83q32 -18 64 0t64 0"
              stroke="#fff4a0"
              strokeWidth="3"
            />
          ))}
        </g>
      )}
    </svg>
  );
}

export function MadeForYou({ account, uid, selection, feed, player, personal }: Props) {
  const { events, loadArchive, syncing, error } = account.listening;
  const { recommendable, artistAllowed, taste } = personal;
  const [now, setNow] = useState(Date.now);
  const [chosen, choose] = useState<Period>();
  const [tuning, tune] = useState(false);
  const current = periodOf(now);
  const period = chosen ?? current;
  useEffect(() => {
    loadArchive(true);
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [loadArchive]);
  useEffect(() => choose(undefined), [current]);
  const { likedSongs, userPlaylists, followed } = account;
  const at = useMemo(() => Date.now(), [now, events]);
  const { daily, repeat, forgotten, badges } = useMemo(() => {
    const history = events.filter((e) => recommendable(e.song));
    const saved = uniqueTracks([...likedSongs, ...userPlaylists.flatMap((p) => p.songs)]).filter(recommendable);
    return {
      daily: daylist({
        uid,
        now: at,
        period,
        events: history,
        saved,
        trending: feed.homeData.trending.filter(recommendable),
        languages: feed.langs,
        followed: followed.filter(artistAllowed).map((a) => a.name),
        taste,
      }),
      repeat: onRepeat(history, at),
      forgotten: rediscover(history, saved, at),
      badges: personality(events, at),
    };
  }, [
    uid,
    at,
    events,
    likedSongs,
    userPlaylists,
    followed,
    recommendable,
    artistAllowed,
    feed.homeData.trending,
    feed.langs,
    taste,
    period,
  ]);

  const card = (key: string, title: string, description: string, songs: Track[], empty: string) => {
    const mix = {
      id: 'personal-' + key + '-' + dateValue(now),
      name: title,
      description,
      songs,
      image: songs[0]?.image,
      mix: true,
    };
    return (
      <article className={'made-mix ' + key.toLowerCase()}>
        <button
          className="made-open"
          aria-label={'Open ' + title}
          disabled={!songs.length}
          onClick={() => selection.openLocal(mix)}
        >
          <Sleeve kind={key} />
          <span>
            <b>{title}</b>
            <small>{songs.length ? description : syncing ? 'Checking your history…' : empty}</small>
            {!!songs.length && (
              <strong>
                {songs.length} {songs.length === 1 ? 'song' : 'songs'} <Ic.back s={15} />
              </strong>
            )}
          </span>
        </button>
        {!!songs.length && (
          <button
            className="made-play"
            aria-label={'Play ' + title}
            disabled={!account.device.online}
            onClick={() => player.playSong(songs, 0, { order: 'sequential' })}
          >
            <Ic.play s={19} />
          </button>
        )}
      </article>
    );
  };
  return (
    <section className="made-for-you">
      <div className="history-heading">
        <h2>Made for you</h2>
        <button type="button" className="btn" onClick={() => tune(true)} aria-label="Tune recommendations">
          <Ic.tune s={17} />
          {tastes[taste]}
        </button>
      </div>
      {error && (
        <p role="alert" className="hint">
          History sync is unavailable. Picks use your available plays.
        </p>
      )}
      {!account.device.online && <p className="hint">Connect to play these mixes and update your history.</p>}
      <div className="daylist-choices" role="group" aria-label="Daylist time">
        {periods.map((part) => (
          <button
            key={part}
            type="button"
            aria-pressed={part === period}
            onClick={() => choose(part === current ? undefined : part)}
          >
            {part}
            {part === current && <i aria-label="current time" />}
          </button>
        ))}
      </div>
      {card(
        period,
        period + ' Daylist',
        'Songs for this time of day, refreshed daily.',
        daily,
        'Listen or save a song to start your Daylist.',
      )}
      <div className="rotation-pair">
        {card(
          'repeat',
          'On Repeat',
          'Your top tracks from the last 30 days.',
          repeat,
          'Play some music to start your chart.',
        )}
        {card(
          'rediscover',
          'Rediscover',
          'Favorites outside your recent rotation.',
          forgotten,
          'Older favorites will appear after 30 days.',
        )}
      </div>
      <section className="personality">
        <h3>Music personality</h3>
        <p className="hint">Based on your last 30 days of listening.</p>
        {badges.length ? (
          <div className="badge-shelf">
            {badges.map((badge, i) => {
              const Icon = [Ic.music, Ic.user, Ic.history, Ic.disc][i];
              return (
                <div key={badge.label} className="taste-badge">
                  <span>
                    <Icon s={18} />
                    {badge.label}
                  </span>
                  <b>{badge.title}</b>
                  <small>{badge.detail}</small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="empty">Your listening badges appear here as you play music.</p>
        )}
      </section>
      {tuning && (
        <Modal titleId="tune-heading" onClose={() => tune(false)}>
          <div className="choice-heading">
            <h2 id="tune-heading">Recommendations</h2>
            <button aria-label="Close recommendations" onClick={() => tune(false)}>
              <Ic.x />
            </button>
          </div>
          <TasteControl personal={personal} />
        </Modal>
      )}
    </section>
  );
}
