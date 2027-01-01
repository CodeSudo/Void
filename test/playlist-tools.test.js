import test from 'node:test';
import assert from 'node:assert/strict';
import { shuffledQueue, restoreUpcoming } from '../src/player/shuffle.ts';
import { advanceIndex } from '../src/player/transitions.ts';
import { swipeDirection } from '../src/player/mini.ts';
import { indexPlaylist, playlistView, editedTracks } from '../src/library/playlistTools.ts';
import { profileFields } from '../src/library/playlistProfile.ts';
import { canRecover, RETENTION_MS } from '../src/library/recovery.ts';
import { trackKey } from '../src/domain/tracks.ts';

const songs = [
  {
    id: 'a',
    name: 'Zulu',
    duration: '45',
    primaryArtists: 'Amélie',
    language: 'Hindi',
    album: { name: 'Red &amp; Blue' },
    downloadUrl: [{ url: 'example' }],
  },
  { id: 'b', name: 'Track 12', duration: 30, primaryArtists: 'नमस्ते', language: 'Tamil', source: 'youtube' },
  { id: 'a', name: 'Track 2', primaryArtists: 'Sample', source: 'youtube' },
  { id: 'd', name: 'Absent', source: 'saavn' },
];
const [a, b, c, d] = songs;
test('shuffle visits every distinct ID before intentional repeats without changing the saved list', () => {
  const original = [a, a, b, c, b, d, d, a];
  for (const value of [0, 0.1, 0.5, 0.9, 0.999]) {
    const plan = shuffledQueue(original, -1, () => value);
    assert.equal(new Set(plan.queue.slice(0, 4).map(trackKey)).size, 4);
    assert.deepEqual(
      plan.order.slice().sort((a, b) => a - b),
      [0, 1, 2, 3, 4, 5, 6, 7],
    );
    assert.deepEqual(original, [a, a, b, c, b, d, d, a]);
    assert.equal(advanceIndex(plan.queue.length, 7, 'none'), null);
    assert.equal(advanceIndex(plan.queue.length, 7, 'all'), 0);
    assert.equal(advanceIndex(plan.queue.length, 0, 'one'), null);
  }
});
test('shuffle preserves played prefix, skips repeated identities and restores upcoming order by position', () => {
  const original = [a, b, a, c, d, b];
  const plan = shuffledQueue(original, 1, () => 0);
  assert.deepEqual(plan.queue.slice(0, 2), [a, b]);
  assert.deepEqual(plan.queue.slice(2, 4), [d, c]);
  assert.deepEqual(restoreUpcoming(plan, 2), [a, b, d, a, c, b]);
  assert.deepEqual(shuffledQueue([]).queue, []);
  assert.deepEqual(shuffledQueue([a], 0).queue, [a]);
});
test('playlist search uses multilingual credits, album and language and does not mutate order', () => {
  const rows = indexPlaylist(songs);
  const find = (query, sort = 'saved', filter) => playlistView(rows, query, sort, filter).map((row) => row.index);
  assert.deepEqual(find('amelie BLUE zulu'), [0]);
  assert.deepEqual(find('नमस्ते'), [1]);
  assert.deepEqual(find('', 'saved', 'lang:tamil'), [1]);
  assert.deepEqual(find('', 'title'), [3, 2, 1, 0]);
  assert.deepEqual(find('youtube'), []);
  assert.deepEqual(find('', 'recent'), [3, 2, 1, 0]);
  assert.deepEqual(find('', 'duration'), [1, 0, 2, 3]);
  assert.deepEqual(find('', 'longest'), [0, 1, 2, 3]);
  assert.deepEqual(find('', 'language'), [0, 1, 2, 3]);
  assert.deepEqual(find(''), [0, 1, 2, 3]);
  assert.deepEqual(
    playlistView(rows, '', 'saved', 'issues', new Set(['youtube:b'])).map((row) => row.index),
    [1, 3],
  );
});
test('exact repeat detection and positional edits preserve similar names, source IDs, and unsupported entries', () => {
  const legacy = { source: 'retired', id: 3, name: 'Legacy' };
  const raw = [legacy, a, b, c, { ...a, source: 'saavn' }, a];
  const rows = indexPlaylist(raw.slice(1));
  assert.deepEqual(
    rows.map((row) => row.first),
    [undefined, undefined, undefined, 0, 0],
  );
  assert.deepEqual(
    editedTracks(
      raw,
      new Map([
        [3, null],
        [2, d],
      ]),
    ),
    [legacy, a, b, d, a],
  );
  assert.deepEqual(
    editedTracks(
      [c, a, a],
      new Map([
        [3, null],
        [2, d],
      ]),
      2,
    ),
    [d, a],
  );
});
test('the 10,000th item is searchable beyond the rendered page and keeps its raw position', () => {
  const rows = indexPlaylist(
    Array.from({ length: 10000 }, (_, index) => ({ ...a, id: index, name: 'Name ' + index })),
  );
  assert.equal(playlistView(rows, '9999', 'title')[0].index, 9999);
  assert.equal(playlistView(rows, '', 'title')[9].index, 9);
});
test('bounded cover metadata and exact 30-day recovery window', () => {
  assert.deepEqual(profileFields({ color: 'garbage', cover: 'https://invalid.test', description: [] }), {});
  assert.deepEqual(profileFields({ color: '#00ffee', cover: 'data:image/jpeg;base64,AA==' }), {
    color: '#00ffee',
    image: 'data:image/jpeg;base64,AA==',
  });
  assert.equal(canRecover(1234, 1234 + RETENTION_MS - 1), true);
  assert.equal(canRecover(1234, 1234 + RETENTION_MS), false);
  assert.equal(canRecover(0, 1), false);
});
test('player gestures ignore short drags, diagonals, downward motion and holds', () => {
  assert.equal(swipeDirection(-55, 10, 200), 'next');
  assert.equal(swipeDirection(65, 10, 220), 'previous');
  assert.equal(swipeDirection(0, -80, 220), 'expand');
  for (const [dx, dy, time] of [
    [35, 0, 100],
    [55, 52, 100],
    [0, 100, 50],
    [120, 0, 700],
  ])
    assert.equal(swipeDirection(dx, dy, time), null);
});
