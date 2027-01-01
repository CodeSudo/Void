import type { CatalogItem } from '../domain/music';
import { fold } from '../library/library';
import { LANGS } from './languages';
import type { Shelf } from './api';

export const periods = ['Daily', 'Weekly'] as const;
export type Period = (typeof periods)[number];
const cadence = {
  Daily: /\b(?:daily|today|today's|today’s|day)\b/,
  Weekly: /\b(?:weekly|this week|week|week's|week’s)\b/,
};
const namedChart = /\b(?:top(?:\s*\d+)?|charts?|trending|hits?|superhits?|chartbusters?|countdown|most played)\b/;
const languages = new RegExp('\\b(' + LANGS.join('|') + ')\\b');
const languageOf = (text: string) => text.match(languages)?.[1] || (/\bbollywood\b/.test(text) ? 'hindi' : '');

// A top playlist without frequency metadata is useful, but never a dated ranking.
export function regionalCharts(language: string, period: Period, feed: Shelf[], items: CatalogItem[]) {
  const exact = new Map<string, CatalogItem>();
  const related = new Map<string, CatalogItem>();
  const opposite = period === 'Daily' ? 'Weekly' : 'Daily';
  function collect(item: CatalogItem, shelf = '') {
    if (!item?.id || (item.type && item.type !== 'playlist')) return;
    const label = fold(item.name || item.title);
    const info = fold([item.subtitle, shelf].filter(Boolean).join(' '));
    if ((languageOf(label) || languageOf(fold(item.language)) || languageOf(info)) !== language) return;
    const text = label + ' ' + info;
    if (!namedChart.test(text) || cadence[opposite].test(text)) return;
    if (cadence[period].test(text)) exact.set(String(item.id), item);
    else if (!/\b(?:monthly|annual|yearly|decade|year|month)\b/.test(text)) related.set(String(item.id), item);
  }
  for (const section of feed)
    for (const item of section.items) collect(item, section.title + ' ' + section.subtitle);
  for (const item of items) collect(item);
  return {
    charts: [...exact.values()],
    related: [...related.values()].filter((item) => !exact.has(String(item.id))),
  };
}
