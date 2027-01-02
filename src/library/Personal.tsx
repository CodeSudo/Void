import { StatsCard } from '../social/MusicCard';
import { RecapPlaylist, type RecapActions } from './RecapPlaylist';
import type { Listen } from './playHistory';
import type { TasteLevel } from './picks';
import { getMonth, streaks } from './recaps';
import type { Track, CatalogItem, Artwork, Playlist, Artist } from '../domain/music';
import { isYear, type Year } from './listening';
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../platform/database';
import { topOf, fmtDuration } from '../domain/userdata';
import { dailyMixes, calendarDay, recapTitle } from './listening';
import { Ic } from '../ui/icons';

export function DailyMixes({
  more,
  events,
  allowed,
  taste,
  uid,
  liked,
  history,
  playlists,
  trending,
  followed,
  open,
  image,
  play,
}: {
  uid: string;
  events: Listen[];
  allowed: (song: Track) => boolean;
  taste: TasteLevel;
  more(): void;
  liked: Track[];
  history: Track[];
  playlists: Playlist[];
  trending: Track[];
  followed: Artist[];
  open(item: CatalogItem): void;
  image(art?: Artwork): string;
  play(list: Track[], i: number): void;
}) {
  const [day, setDay] = useState(() => calendarDay(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setDay(calendarDay(new Date())), 60000);
    return () => clearInterval(timer);
  }, []);
  const cards = useMemo(
    () =>
      dailyMixes({
        uid,
        day,
        liked,
        history,
        playlists,
        trending,
        followed,
        events: events.filter((e) => allowed(e.song)),
        now: Date.now(),
        taste,
      }),
    [uid, day, liked, history, playlists, trending, followed, events, allowed, taste],
  );
  if (!cards.length) return null;
  return (
    <section className="shelf">
      <div className="mix-heading">
        <h2>Daily mixes</h2>
        <button className="link-btn" onClick={more}>
          Made for you
        </button>
      </div>
      <div className="daily-mixes">
        {cards.map((mix) => (
          <div key={mix.id} className="mix-tile">
            <button onClick={() => open(mix)} className="mix-open">
              <span className="collage">
                {mix.songs.slice(0, 4).map((song, i) => (
                  <img key={i} src={image(song.image)} alt="" />
                ))}
              </span>
              <span>
                <b>{mix.name}</b>
                <small>{mix.description}</small>
              </span>
            </button>
            <button className="pbtn" aria-label={'Play ' + mix.name} onClick={() => play(mix.songs, 0)}>
              <Ic.play s={17} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

const month = (i: number) => new Date(2000, i, 1).toLocaleString(undefined, { month: 'short' });
const minutes = (seconds: number) => (seconds < 60 ? seconds + ' sec' : fmtDuration(seconds));

export function Recap({
  uid,
  image,
  account,
  open,
  play,
}: RecapActions & { uid: string; image(art?: Artwork): string }) {
  const { loadArchive } = account.listening;
  useEffect(() => loadArchive(true), [loadArchive]);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(
      () => setToday((now) => (calendarDay(now) === calendarDay(new Date()) ? now : new Date())),
      60000,
    );
    return () => clearInterval(id);
  }, []);
  const current = today.getFullYear();
  const [period, setPeriod] = useState(-1);
  const [years, setYears] = useState<Record<string, Year> | null>(null);
  const [year, setYear] = useState(current);
  const [error, setError] = useState(false);
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'users', uid, 'years'),
        (snap) => {
          const records: Record<string, Year> = {};
          for (const doc of snap.docs) {
            const data = doc.data();
            if (isYear(data)) records[doc.id] = data;
          }
          setYears(records);
        },
        () => setError(true),
      ),
    [uid],
  );
  if (error)
    return (
      <p className="empty" role="alert">
        Couldn’t load your recap. Check your connection or library permissions.
      </p>
    );
  if (!years)
    return (
      <p role="status" className="empty">
        Loading recap…
      </p>
    );
  const annual = years[year];
  const streak = streaks(years, today);
  const detail = getMonth(annual, period);
  const recap = period < 0 ? annual : detail;
  const seconds = period < 0 ? annual?.seconds : annual?.months[period];
  const heading =
    period < 0
      ? recapTitle(year, annual?.plays)
      : new Date(year, period, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const dayCount = Object.values(detail?.days ?? {}).filter((n) => n > 0).length;
  const choices = [...new Set([String(current), ...Object.keys(years)])].sort().reverse();
  const cards: Array<[string, ReturnType<typeof topOf>]> = recap
    ? [
        ['Top songs', topOf(recap.songs)],
        ['Top artists', topOf(recap.artists)],
      ]
    : [];
  const peak = Math.max(1, ...(annual?.months || []));
  return (
    <section className="year-review">
      <header>
        <h2>{heading}</h2>
        <div className="recap-filters">
          <select value={period} aria-label="Recap period" onChange={(e) => setPeriod(Number(e.target.value))}>
            <option value={-1}>Full year</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i}>
                {new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' })}
              </option>
            ))}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Recap year">
            {choices.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
      </header>
      <div className="streak-card">
        <div>
          <strong>{streak.current}</strong> day{streak.current === 1 ? '' : 's'} in a row
        </div>
        <div>
          Longest streak ·{' '}
          <b>
            {streak.longest} {streak.longest === 1 ? 'day' : 'days'}
          </b>
        </div>
        <small>
          {streak.today
            ? 'You listened today.'
            : streak.current
              ? 'Listen today to continue your streak.'
              : 'One qualifying listen a day builds a streak.'}
        </small>
      </div>
      {!seconds ? (
        <p className="empty">
          No listens recorded for this period. Play a song for 30 seconds or half of a shorter track to qualify.
        </p>
      ) : (
        <>
          {recap && Object.keys(recap.songs).length > 0 && (
            <RecapPlaylist
              key={year + '-' + period}
              account={account}
              open={open}
              play={play}
              period={period < 0 ? String(year) : heading}
              ranks={recap.songs}
            />
          )}
          {recap && recap.plays > 0 && <StatsCard stats={recap} label={period < 0 ? String(year) : heading} />}
          <div className="year-summary">
            <div>
              <strong>{minutes(seconds)}</strong>
              <span>listened</span>
            </div>
            {recap && (
              <>
                <div>
                  <strong>{recap.plays.toLocaleString()}</strong>
                  <span>{recap.plays === 1 ? 'play' : 'plays'}</span>
                </div>
                {period < 0 && annual ? (
                  <div>
                    <strong>{month(annual.months.indexOf(peak))}</strong>
                    <span>busiest month</span>
                  </div>
                ) : (
                  <div>
                    <strong>{dayCount}</strong>
                    <span>{dayCount === 1 ? 'active day' : 'active days'}</span>
                  </div>
                )}
              </>
            )}
          </div>
          {period >= 0 && (!detail || detail.seconds < seconds) && (
            <p className="hint">
              Earlier listens only include total time. Daily activity and rankings start with new plays.
            </p>
          )}
          {period >= 0 && detail && (
            <>
              <h3>Listening days</h3>
              <div className="day-grid">
                {Array.from({ length: new Date(year, period + 1, 0).getDate() }, (_, i) => {
                  const count = detail.days[i + 1] || 0;
                  const label = month(period) + ' ' + (i + 1) + ' · ' + count + (count === 1 ? ' play' : ' plays');
                  return (
                    <span key={i} className={count ? 'played' : ''} title={label}>
                      <span aria-hidden="true">{i + 1}</span>
                      <span className="sr">{label}</span>
                    </span>
                  );
                })}
              </div>
            </>
          )}
          {period < 0 && annual && (
            <>
              <h3>Listening by month</h3>
              <div className="month-bars">
                {annual.months.map((seconds, i) => (
                  <div key={i} title={month(i) + ' · ' + minutes(seconds)}>
                    <span className="sr">
                      {month(i)} {minutes(seconds)}
                    </span>
                    <i
                      className={seconds === peak ? 'peak' : undefined}
                      style={{ height: Math.max(3, (seconds * 100) / peak) + '%' }}
                      aria-hidden="true"
                    />
                    <small aria-hidden="true">{month(i)}</small>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="year-ranks">
            {cards.map(([title, items]) =>
              items.length ? (
                <section key={title}>
                  <h3>{title}</h3>
                  <ol>
                    {items.map((s) => (
                      <li key={s.key}>
                        {s.image && <img src={image(s.image)} alt="" loading="lazy" />}
                        <span className="meta">
                          <b>{s.name}</b>
                          {s.artist && <small>{s.artist}</small>}
                        </span>
                        <strong>{s.n}×</strong>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null,
            )}
          </div>
        </>
      )}
    </section>
  );
}
