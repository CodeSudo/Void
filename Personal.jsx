import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from './src/platform/database';
import { topOf, fmtDuration } from './src/domain/userdata';
import { dailyMixes, calendarDay, recapTitle } from './src/library/listening';
import { Ic } from './icons';

export function DailyMixes({ uid, liked, history, playlists, trending, followed, open, image, play }) {
  const [day, setDay] = useState(() => calendarDay(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setDay(calendarDay(new Date())), 60000);
    return () => clearInterval(timer);
  }, []);
  const cards = useMemo(() => dailyMixes({ uid, day, liked, history, playlists, trending, followed }),
    [uid, day, liked, history, playlists, trending, followed]);
  if (!cards.length) return null;
  return <section className="shelf">
    <div className="mix-heading"><h2>Daily mixes</h2><span>Refreshes every day</span></div>
    <div className="daily-mixes">{cards.map(mix => (
      <div key={mix.id} className="mix-tile">
        <button onClick={() => open(mix)} className="mix-open">
          <span className="collage">{mix.songs.slice(0, 4).map((song, i) =>
            <img key={i} src={image(song.image)} alt="" />)}</span>
          <span><b>{mix.name}</b><small>{mix.description}</small></span>
        </button>
        <button className="pbtn" aria-label={'Play ' + mix.name} onClick={() => play(mix.songs, 0)}><Ic.play s={17} /></button>
      </div>
    ))}</div>
  </section>;
}

const month = i => new Date(2000, i, 1).toLocaleString(undefined, { month: 'short' });
const minutes = seconds => seconds < 60 ? seconds + ' sec' : fmtDuration(seconds);

export function Recap({ uid, image }) {
  const current = new Date().getFullYear();
  const [years, setYears] = useState(null);
  const [year, setYear] = useState(current);
  const [error, setError] = useState(false);
  useEffect(() => onSnapshot(collection(db, 'users', uid, 'years'), snap => {
    setYears(Object.fromEntries(snap.docs.map(doc => [doc.id, doc.data()])));
  }, () => setError(true)), [uid]);
  if (error) return <p className="empty" role="alert">Couldn’t load your recap. Check your connection or library permissions.</p>;
  if (!years) return <p role="status" className="empty">Loading recap…</p>;
  const recap = years[year];
  const choices = [...new Set([String(current), ...Object.keys(years)])].sort().reverse();
  const cards = recap ? [['Top songs', topOf(recap.songs)], ['Top artists', topOf(recap.artists)]] : [];
  const peak = Math.max(1, ...(recap?.months || []));
  return <section className="year-review">
    <header>
      <h2>{recapTitle(year, recap?.plays)}</h2>
      <select value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Recap year">
        {choices.map(y => <option key={y}>{y}</option>)}
      </select>
    </header>
    {!recap?.plays ? <p className="empty">Listen for 30 seconds or half a short track to start. This recap counts new listens from this year.</p> : <>
      <div className="year-summary">
        <div><strong>{minutes(recap.seconds)}</strong><span>listened</span></div>
        <div><strong>{recap.plays.toLocaleString()}</strong><span>{recap.plays === 1 ? 'play' : 'plays'}</span></div>
        <div><strong>{month(recap.months.indexOf(peak))}</strong><span>busiest month</span></div>
      </div>
      <h3>Listening by month</h3>
      <div className="month-bars">
        {recap.months.map((seconds, i) => <div key={i} title={month(i) + ' · ' + minutes(seconds)}>
          <span className="sr">{month(i)} {minutes(seconds)}</span>
          <i className={seconds === peak ? 'peak' : undefined} style={{ height: Math.max(3, seconds * 100 / peak) + '%' }} aria-hidden="true" />
          <small aria-hidden="true">{month(i)}</small>
        </div>)}
      </div>
      <div className="year-ranks">{cards.map(([title, items]) => items.length ? <section key={title}>
        <h3>{title}</h3>
        <ol>{items.map(s => <li key={s.key}>
          {s.image && <img src={image(s.image)} alt="" loading="lazy" />}
          <span className="meta"><b>{s.name}</b>{s.artist && <small>{s.artist}</small>}</span>
          <strong>{s.n}×</strong>
        </li>)}</ol>
      </section> : null)}</div>
    </>}
  </section>;
}
