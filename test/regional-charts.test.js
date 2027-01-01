import test from 'node:test';
import assert from 'node:assert/strict';
import { regionalCharts } from '../src/catalog/charts.ts';

test('regional charts combine playlist metadata with shelf captions and keep provider order', () => {
  const hindi = { id: 1, name: 'Hindi Top 50' };
  const other = { id: 'a', name: 'Today’s top hits', language: 'hindi' };
  const feed = [{ title: 'Daily charts', subtitle: '', items: [hindi, { ...other, type: 'song' }] }];
  const { charts, related } = regionalCharts('hindi', 'Daily', feed, [
    hindi,
    other,
    other,
    { id: 2, name: 'Weekly top Hindi' },
    { id: 3, name: 'Tamil Daily Top', language: 'hindi' },
    { id: 4, name: 'Daily favorites' },
  ]);
  assert.deepEqual(charts, [hindi, other]);
  assert.deepEqual(related, []);
});
test('undated regional playlists are fallback links only and wrong periods are never relabeled', () => {
  const week = { id: 'w', name: 'Weekly top Tamil' };
  const generic = { id: 'g', name: 'Tamil Top 50' };
  const pool = [
    week,
    generic,
    { id: 'm', name: 'Tamil monthly chart' },
    { id: 'n', name: 'Tamil hits of the year' },
    { id: 'h', name: 'Daily hits', language: 'hindi' },
  ];
  assert.deepEqual(regionalCharts('tamil', 'Daily', [], pool), { charts: [], related: [generic] });
  assert.deepEqual(regionalCharts('tamil', 'Weekly', [], pool), { charts: [week], related: [generic] });
});
