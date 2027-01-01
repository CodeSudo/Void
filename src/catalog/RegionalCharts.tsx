import { useEffect, useMemo, useState } from 'react';
import { isRecord, isTrack, type CatalogItem } from '../domain/music';
import { getImg, getName } from '../domain/display';
import { API_BASE } from './api';
import { fetchResults, list } from './catalog';
import { LANGS } from './languages';
import { regionalCharts, periods, type Period } from './charts';
import type { HomeFeed } from './useHomeFeed';
import type { Selection } from './useSelection';
import { Ic } from '../ui/icons';

const titleCase = (v: string) => v[0].toUpperCase() + v.slice(1);
async function findCharts(query: string, signal: AbortSignal) {
  const response = await fetchResults<{ data?: { results?: CatalogItem[] } }>(
    API_BASE + '/search/playlists?query=' + encodeURIComponent(query) + '&limit=15',
    { signal },
  );
  return list(response.data?.results).filter((item) => isRecord(item) && isTrack(item));
}

export function RegionalCharts({ feed, selection }: { feed: HomeFeed; selection: Selection }) {
  const [language, setLanguage] = useState(feed.langs[0] || 'hindi');
  const [period, setPeriod] = useState<Period>('Daily');
  const [retry, setRetry] = useState(0);
  const key = language + period + retry;
  const [results, setResults] = useState<{ key: string; items: CatalogItem[]; failed: boolean }>();
  const busy = results?.key !== key;
  const region = titleCase(language);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let active = true;
    const terms = [region + ' ' + period + ' Top', region + ' Top 50'];
    Promise.allSettled(terms.map((term) => findCharts(term, controller.signal))).then((responses) => {
      clearTimeout(timer);
      if (active)
        setResults({
          key,
          items: responses.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
          failed: responses.some((r) => r.status === 'rejected'),
        });
    });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, region, period]);
  const { charts, related } = useMemo(
    () =>
      regionalCharts(language, period, feed.launch, [
        ...feed.homeData.charts,
        ...(!busy && results ? results.items : []),
      ]),
    [language, period, feed.launch, feed.homeData.charts, busy, results],
  );
  const picks = charts.length ? charts : busy ? [] : related;
  return (
    <section className="shelf regional-charts" aria-labelledby="regional-title">
      <div className="chart-controls">
        <h2 id="regional-title">Regional charts</h2>
        <label>
          <span className="sr">Chart language</span>
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGS.map((lang) => (
              <option key={lang} value={lang}>
                {titleCase(lang)}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Chart period" className="chips">
          {periods.map((value) => (
            <button
              key={value}
              className={'chip' + (period === value ? ' on' : '')}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
            >
              {value}
            </button>
          ))}
        </div>
      </div>
      <p className="hint" role="status">
        {charts.length ? (
          'Browse ' + period.toLowerCase() + ' chart playlists on JioSaavn.'
        ) : busy ? (
          'Checking JioSaavn charts…'
        ) : (
          <>
            {results?.failed
              ? 'Couldn’t check all charts. '
              : 'No ' + period.toLowerCase() + ' chart found for ' + region + '. '}
            {related.length > 0 && 'Other top playlists in ' + region + ' appear below. '}
            {results?.failed && (
              <button className="link-btn" onClick={() => setRetry((n) => n + 1)}>
                Retry charts
              </button>
            )}
          </>
        )}
      </p>
      {picks.length > 0 && (
        <div className="regional-list">
          {picks.slice(0, 6).map((item) => (
            <button key={item.id} onClick={() => selection.handleCardClick(item, 'playlist')}>
              <img alt="" src={getImg(item.image)} loading="lazy" />
              <span>{getName(item)}</span>
              <Ic.next s={16} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
