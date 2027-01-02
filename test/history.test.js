import test from 'node:test';
import assert from 'node:assert/strict';
import {
  historyWriter,
  historyPage,
  offlinePlays,
  pagePlays,
  mergePlays,
  distinctPlays,
  filterPlays,
  previousPlays,
  cutoff,
  dateValue,
  DAY,
  HISTORY_PAGE,
} from '../src/library/playHistory.ts';
const now = new Date(2027, 0, 2, 14, 10).getTime();
const song = {
  id: '1',
  name: 'Test song',
  language: 'Hindi',
  primaryArtists: 'Sample',
  album: { name: 'Demo' },
  downloadUrl: [{ url: 'fixture' }],
};
let key = 0;
const create = () => historyWriter(() => String(++key));
test('play pages rotate with time and size without collapsing repeated listens', () => {
  const write = create();
  const plays = Array.from({ length: 140 }, (_, i) => write(song, now + i));
  assert.equal(new Set(plays.map((row) => row.page)).size, 3);
  assert.equal(plays[0].page, plays[HISTORY_PAGE - 1].page);
  assert.notEqual(plays.at(-1).page, write(song, now + DAY).page);
  const merged = mergePlays(plays.slice(0, 10), plays);
  assert.equal(merged.length, 140);
  assert.equal(merged[0].at, now + 139);
  assert.equal(distinctPlays(merged).length, 1);
  const snapshot = historyPage(plays[0]);
  snapshot.plays.bad = 'not json';
  assert.deepEqual(pagePlays(plays[0].page, snapshot), [plays[0]]);
  assert.deepEqual(pagePlays('page', { ...snapshot, day: -1 }), []);
  assert.equal(distinctPlays(mergePlays(plays, previousPlays([{ ...song, source: 'youtube' }]))).length, 2);
});
test('offline restart keeps separate starts but does not count a pending write twice', () => {
  const write = create();
  const first = write(song, now - 100);
  const last = write(song, now);
  const cache = distinctPlays(mergePlays([first, last]));
  assert.deepEqual(offlinePlays(cache, [first, last]), [last, first]);
  assert.equal(offlinePlays(cache, [first]).length, 2);
  assert.equal(offlinePlays(cache, [])[0].at, now);
});
test('long credits and oversized cover images cannot block playback history', () => {
  const write = create();
  const big = write(
    {
      ...song,
      image: 'data:image/png,' + 'x'.repeat(18000),
      primaryArtists: Array.from({ length: 380 }, (_, i) => 'Singer ' + i).join(', '),
      downloadUrl: [...song.downloadUrl, { url: 'data:audio/wav,huge' }],
    },
    now,
  );
  const data = historyPage(big);
  const [saved] = pagePlays(big.page, data);
  assert.equal(saved.song.id, song.id);
  assert.deepEqual(saved.song.downloadUrl, song.downloadUrl);
  assert.equal(saved.song.image, '');
  assert.equal(previousPlays([{ ...song, playedAt: Number.MAX_SAFE_INTEGER }])[0].at, 0);
});
test('history filters match local calendar days inclusively across years and keep undated records separate', () => {
  const write = create();
  const before = cutoff(now, 3);
  const old = previousPlays([song]);
  const plays = mergePlays([write(song, now), write(song, before), write(song, before - 1)], old);
  assert.equal(dateValue(before), '2026-12-31');
  assert.equal(filterPlays(plays, 'DEMO sample', dateValue(before), dateValue(now)).length, 2);
  assert.equal(filterPlays(plays, 'Hindi', '', dateValue(before)).length, 2);
  assert.equal(filterPlays(plays, 'test sample', '', '').length, 4);
  assert.equal(filterPlays(plays, 'absent', '', '').length, 0);
  assert.equal(plays.at(-1).at, 0);
});
