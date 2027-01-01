import test from 'node:test';
import assert from 'node:assert/strict';
import { smartQueue, restoreUpcoming, suggested } from '../src/player/shuffle.ts';
import { monday, weeklySongs, discoveryQueries } from '../src/catalog/weekly.ts';

const song = (id, artist = 'Sample') => ({
  id,
  name: 'Test ' + id,
  source: 'saavn',
  primaryArtists: artist,
  language: 'hindi',
  downloadUrl: [{ url: 'fixture' }],
});
const list = Array.from({ length: 6 }, (_, i) => song(i));

test('Smart Shuffle keeps the original playlist intact and strips only unplayed suggestions on restore', () => {
  const queue = [...list, list[0]];
  const plan = smartQueue(
    queue,
    [
      ...list,
      { ...song(0), id: 'mirror', source: 'youtube' },
      song(8),
      song(8),
      song(9),
      { id: 'x', name: 'missing' },
    ],
    () => 0.4,
  );
  assert.deepEqual(
    plan.queue.filter(suggested).map((s) => s.id),
    [8, 9],
  );
  assert.ok(suggested(plan.queue[3]) && suggested(plan.queue[7]));
  assert.equal(plan.queue.length, 9);
  assert.equal(new Set(plan.queue.filter((s) => !suggested(s)).slice(0, 6)).size, 6);
  assert.ok(queue.every((s) => !suggested(s)));
  const restored = restoreUpcoming(plan, 3);
  assert.deepEqual(restored.slice(0, 4), plan.queue.slice(0, 4));
  assert.deepEqual(
    restored.slice(4),
    queue.filter((_, i) => !plan.order.slice(0, 4).includes(i)),
  );
  assert.deepEqual(restoreUpcoming(plan, -1), queue);
});
test('Discover Weekly rolls over on local Monday across year boundaries', () => {
  assert.equal(monday(new Date(2027, 0, 3, 23, 59)), '2026-12-28');
  assert.equal(monday(new Date(2027, 0, 4)), '2027-1-4');
  assert.equal(discoveryQueries([], ['hindi'], 'a').length, 4);
  assert.ok(discoveryQueries(['Sample'], ['hindi'], 'a').includes('Sample songs'));
});
test('weekly picks use only playable fresh tracks, rotate and retain available previous picks', () => {
  const songs = Array.from({ length: 74 }, (_, i) => song(i, 'Artist ' + (i % 5)));
  const pool = [
    ...songs,
    ...songs,
    { ...songs[0], id: 'mirror', source: 'youtube' },
    { name: 'missing', id: 'bad' },
  ];
  const picks = (seed, order = []) => weeklySongs(pool, songs.slice(0, 10), ['Artist 1'], ['hindi'], seed, order);
  const first = picks('this');
  assert.equal(first.length, 30);
  assert.equal(new Set(first.map((s) => s.id)).size, 30);
  assert.equal(new Set(first.slice(0, 5).map((s) => s.primaryArtists)).size, 5);
  assert.ok(first.every((s) => s.id >= 10));
  assert.deepEqual(first, picks('this'));
  assert.notDeepEqual(first, picks('next'));
  assert.deepEqual(picks('next', ['saavn:20', 'saavn:15']).slice(0, 2), [songs[20], songs[15]]);
  assert.deepEqual(weeklySongs([], [], [], [], 'seed'), []);
});
