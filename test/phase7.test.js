import test from 'node:test';
import assert from 'node:assert/strict';
import { daylist, periodOf, personality } from '../src/library/daylist.ts';
import { parseTaste, blend, onRepeat, rediscover, whyThisSong } from '../src/library/picks.ts';
import { radioMix } from '../src/library/discovery.ts';
import { addYearPlay, dailyMixes } from '../src/library/listening.ts';
import { cutoff } from '../src/library/playHistory.ts';
import { recapSongs } from '../src/library/rankedTracks.ts';
import { trimSong } from '../src/domain/userdata.ts';
import { smartQueue, suggested } from '../src/player/shuffle.ts';
const now = new Date(2027, 0, 2, 19, 40).getTime();
const song = (id, fields = {}) => ({
  id: String(id),
  name: 'Sample ' + id,
  language: 'hindi',
  primaryArtists: 'Artist ' + id,
  source: 'saavn',
  downloadUrl: [{ url: 'fixture' }],
  ...fields,
});
const listen = (id, at, extra) => ({ id: 'e' + at, at, page: 'page', song: song(id, extra) });
const ids = (list) => list.map((s) => s.id);
test('On Repeat uses individual starts, local 30-day boundaries and deterministic recency ties', () => {
  const start = cutoff(now);
  const events = [
    listen(1, start - 1),
    listen(1, start),
    listen(2, now),
    listen(1, start + 1),
    listen(9, 0),
    listen(3, now + 1),
    listen(5, now - 1),
    listen(6, now, { downloadUrl: [] }),
  ];
  const list = onRepeat(events, now);
  assert.deepEqual(ids(list), ['1', '2', '5']);
  assert.match(whyThisSong(list[0]).reason, /2 times/);
  assert.equal(whyThisSong(events[1].song), undefined);
  assert.equal(whyThisSong(trimSong(list[0])), undefined);
  assert.equal(whyThisSong(JSON.parse(JSON.stringify(list[0]))), undefined);
  assert.equal(
    onRepeat(
      Array.from({ length: 44 }, (_, i) => listen(i, now - i)),
      now,
    ).length,
    30,
  );
});
test('Rediscover excludes recently replayed tracks and undated old entries, while recovering older favorites', () => {
  const past = cutoff(now) - 100;
  const events = [
    listen(1, past),
    listen(1, past - 50),
    listen(2, past),
    listen(2, now),
    listen(3, past),
    listen(4, 0),
    listen(5, past),
  ];
  const list = rediscover(
    events,
    [2, 3, 4, 6, 6].map((id) => song(id)),
    now,
  );
  assert.deepEqual(ids(list), ['1', '3', '6']);
  assert.match(whyThisSong(list[0]).reason, /last recorded play/);
  assert.match(whyThisSong(list[2]).reason, /library/);
});
test('daylists change with listening time and remain stable for the same date, period and account', () => {
  const hour = (h) => new Date(2027, 0, 1, h).getTime();
  assert.deepEqual(
    [4, 5, 11, 12, 16, 17, 23].map((h) => periodOf(hour(h))),
    ['Evening', 'Morning', 'Morning', 'Afternoon', 'Afternoon', 'Evening', 'Evening'],
  );
  const input = {
    uid: 'a',
    now,
    events: [listen(1, hour(8)), listen(2, hour(14)), listen(3, hour(20))],
    saved: [],
    trending: [song(7), song(8)],
    languages: ['hindi'],
    followed: [],
    taste: 'balanced',
  };
  for (const [i, period] of ['Morning', 'Afternoon', 'Evening'].entries()) {
    const picks = daylist({ ...input, period });
    assert.deepEqual(picks, daylist({ ...input, period }));
    assert.equal(picks[0].id, String(i + 1));
    assert.equal(whyThisSong(picks[0]).mix, period + ' Daylist');
    assert.equal(new Set(ids(picks)).size, picks.length);
  }
  assert.deepEqual(daylist({ ...input, events: [], trending: [], period: 'Morning' }), []);
});
test('badges report only observed artists, language and habits from dated plays', () => {
  const events = [
    listen(1, now),
    listen(1, now - 100),
    listen(2, now - 200, { language: 'tamil' }),
    listen(5, 0),
    listen(3, cutoff(now) - 1),
  ];
  const badges = personality(events, now);
  assert.deepEqual(
    badges.map((b) => b.title),
    ['Hindi fan', 'Artist 1', 'Evening listener'],
  );
  assert.match(badges[0].detail, /2 plays/);
  assert.deepEqual(personality([], now), []);
  assert.equal(personality([listen(1, now, { language: '', primaryArtists: '' })], now).length, 1);
});
test('taste targets are reflected in mixed playlists and fall back when one pool runs out', () => {
  const saved = Array.from({ length: 30 }, (_, i) => song(i));
  const trending = Array.from({ length: 30 }, (_, i) => song(i + 40));
  const n = (rows) => rows.filter((s) => +s.id < 30).length;
  assert.equal(parseTaste('corrupt'), 'balanced');
  for (const [taste, expected] of [
    ['familiar', 16],
    ['balanced', 10],
    ['explore', 4],
  ]) {
    assert.equal(n(blend(saved, trending, taste, 20)), expected);
    const radio = radioMix(song('seed'), saved, trending, [], taste, 'Smart Shuffle');
    assert.equal(n(radio), expected);
    const extra = smartQueue([song('seed')], radio).queue.find(suggested);
    assert.equal(whyThisSong(extra).mix, 'Smart Shuffle');
    const [mix] = dailyMixes({
      uid: 'u',
      day: 'today',
      liked: saved,
      history: [],
      playlists: [],
      trending,
      followed: [],
      taste,
    });
    assert.equal(n(mix.songs), Math.round((expected * 24) / 20));
    assert.equal(whyThisSong(mix.songs[0]).mix, 'Daily mix');
  }
  assert.deepEqual(blend([], trending, 'familiar', 3), trending.slice(0, 3));
  assert.deepEqual(blend(saved, [], 'explore', 2), saved.slice(0, 2));
});
test('monthly and yearly playlists match exact recording IDs across sources and preserve ranked order', async () => {
  const date = new Date(now);
  let year;
  const saved = song('a.b');
  const video = song('a.b', { source: 'youtube' });
  for (const s of [video, saved, saved]) year = addYearPlay(year, s, 60, date);
  for (const ranks of [year.songs, year.details[0].songs]) {
    const { songs, skipped } = await recapSongs(
      ranks,
      [saved],
      'Test',
      async (ref) => {
        assert.equal(ref.source, 'youtube');
        assert.equal(ref.id, 'a.b');
        return video;
      },
      new AbortController().signal,
    );
    assert.equal(skipped, 0);
    assert.deepEqual(
      songs.map((s) => s.source),
      ['saavn', 'youtube'],
    );
    assert.equal(whyThisSong(songs[0]).mix, 'Test recap');
    assert.match(whyThisSong(songs[0]).reason, /#1 with 2 plays/);
  }
});
test('legacy recaps compare decoded, shortened titles for saved and resolved recordings', async () => {
  const quoted = song('quoted', { name: 'An artist&#039;s &quot;title&quot;' });
  const long = song('long', { name: 'A very long title '.repeat(10) });
  const ranks = {
    saavn_quoted: { n: 4, name: 'An artist\'s "title"' },
    saavn_long: { n: 3, name: long.name.slice(0, 100) },
    saavn_different: { n: 2, name: 'Another recording' },
  };
  const lookup = async (ref) => (ref.id === 'long' ? long : song(ref.id));
  const result = await recapSongs(ranks, [quoted], 'Year', lookup, new AbortController().signal);
  assert.deepEqual(ids(result.songs), ['quoted', 'long']);
  assert.equal(result.skipped, 1);
});
test('older recap keys skip missing and mismatched recordings, including when lookups time out', async () => {
  const ranks = {
    saavn_1: { n: 6, name: 'Sample 1' },
    saavn_2: { n: 4, name: 'Sample 2' },
    saavn_3: { n: 3, name: 'Sample 3' },
    saavn_4: { n: 2, name: 'Sample 4' },
    invalid: { n: 1, name: 'Sample 1' },
  };
  const controller = new AbortController();
  const lookup = async (ref) => {
    if (ref.id === '2') throw Error('unavailable');
    if (ref.id === '3') return song(7);
    return song(ref.id);
  };
  const result = await recapSongs(ranks, [song(1)], 'Year', lookup, controller.signal);
  assert.deepEqual(ids(result.songs), ['1', '4']);
  assert.equal(result.skipped, 3);
  controller.abort();
  assert.deepEqual(ids((await recapSongs(ranks, [song(1)], 'Year', lookup, controller.signal)).songs), ['1']);
});
