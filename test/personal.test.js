import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultHome,
  parseHome,
  reorderHome,
  moodSongs,
  recentReleases,
  releaseShelf,
} from '../src/catalog/personalize.ts';
import { groupPlaylists, moveList, parseFolders, parseMode, playlistKey } from '../src/library/folders.ts';
import { streaks, getMonth } from '../src/library/recaps.ts';
import { addYearPlay, isYear } from '../src/library/listening.ts';
import { advanceIndex, preloadURL, overlapMs } from '../src/player/transitions.ts';
const song = (id, opts = {}) => ({
  id,
  name: 'Song ' + id,
  source: 'saavn',
  primaryArtists: 'Artist ' + id,
  language: 'hindi',
  downloadUrl: [{ url: 'fixture-' + id }],
  ...opts,
});
const a = song(1),
  b = song(2),
  c = song(3);
const artist = { id: 'a', name: 'Artist 2' };
test('Home restores custom order, rejects corrupt sections and bounds moves', () => {
  assert.deepEqual(parseHome({}), defaultHome);
  assert.deepEqual(parseHome(['__proto__', 'toString']), defaultHome);
  const list = parseHome(['recent', 'bad', 'moods', 'recent', 'discovery']);
  assert.deepEqual(list, ['recent', 'moods', 'discovery']);
  assert.deepEqual(reorderHome(list, 'moods', -1), ['moods', 'recent', 'discovery']);
  assert.equal(reorderHome(list, 'recent', -1), list);
  assert.equal(reorderHome(list, 'discovery', 1), list);
  assert.ok(!defaultHome.includes('moods'));
});
test('releases exclude future, missing, stale and invalid dates and use current year for undated albums', () => {
  const day = new Date(2027, 0, 4);
  const data = {
    topSongs: [
      song(1, { releaseDate: '2027-01-03', album: { id: 'abc' } }),
      song(2, { releaseDate: '2027-01-05' }),
      song(3, { releaseDate: '2026-12-15' }),
      song(4, { releaseDate: '2026-11-31' }),
      song(5, { releaseDate: '2024-02-12' }),
      song(6, { releaseDate: '2027-01-01', downloadUrl: [] }),
      a,
      null,
    ],
    topAlbums: [
      { id: 'a', name: 'First', year: 2027 },
      { id: 'abc', name: 'Same as song', year: 2027 },
      { id: 'b', name: 'Old', year: 1999 },
    ],
  };
  const rows = recentReleases(data, artist, day);
  assert.deepEqual(
    releaseShelf([...rows, ...rows], () => true).map((x) => x.item.id),
    [1, 3, 'a'],
  );
  assert.deepEqual(
    releaseShelf(rows, (t) => t.id !== 3).map((x) => x.item.id),
    [1, 'a'],
  );
  assert.deepEqual(recentReleases({}, artist, day), []);
});
test('artist singles support both playable tracks and album entries', () => {
  const releases = recentReleases(
    {
      singles: [
        { id: 'a1', name: 'Single album', type: 'album', year: 2027 },
        { id: 'a2', name: 'Single', year: 2027 },
        song('s1', { year: 2027, type: 'song' }),
        song('s2', { year: 2027, type: 'song', downloadUrl: [], album: { id: 'a3', name: 'Parent album' } }),
        song('s3', { year: 2027, type: 'song', downloadUrl: [] }),
      ],
      topAlbums: [{ id: 'a3', name: 'Parent album', year: 2027 }],
    },
    artist,
    new Date(2027, 4, 2),
  );
  assert.deepEqual(
    releaseShelf(releases, () => true).map((x) => [x.item.type, x.item.id]),
    [
      ['album', 'a1'],
      ['album', 'a2'],
      ['song', 's1'],
      ['album', 'a3'],
    ],
  );
});
test('mood ranking uses artist affinity, selected language, hidden songs, mood playlists, and discovery', () => {
  const taste = {
    liked: [],
    history: [],
    followed: [artist],
    playlists: [
      { name: 'Chill tracks', songs: [c, a] },
      { name: 'Party', songs: [song(8)] },
    ],
  };
  const candidates = [
    a,
    a,
    b,
    song(4, { language: 'English' }),
    song(5, { language: null }),
    song(6),
    song(7, { downloadUrl: [] }),
  ];
  const list = moodSongs(taste, candidates, 'Hindi', 'Chill', 'day', (x) => x.id !== 6);
  assert.equal(list[0].id, 2);
  assert.deepEqual(list.map((x) => x.id).sort(), [1, 2, 3]);
  assert.deepEqual(
    moodSongs(taste, candidates, 'english', 'Chill', 'day', () => true).map((x) => x.id),
    [4],
  );
  assert.deepEqual(
    moodSongs(taste, candidates, 'tamil', 'Party', 'day', () => true),
    [],
  );
});
test('manual folders disambiguate personal and shared IDs and move without touching source playlists', () => {
  const plain = { id: 'same', songs: [a, b] },
    shared = { ...plain, groupId: 'same' };
  const folders = parseFolders([
    null,
    { id: 'f:a', name: 'A', lists: [playlistKey(plain)] },
    { id: 'f:b', name: 'B', lists: [playlistKey(plain)] },
  ]);
  const updated = moveList(folders, playlistKey(plain), 'f:b');
  assert.deepEqual(folders[0].lists, ['personal:same']);
  const groups = groupPlaylists([plain, shared], updated, 'manual').groups;
  assert.deepEqual(groups.get('f:b').items, [plain]);
  assert.deepEqual(groups.get('unfiled').items, [shared]);
  assert.deepEqual(moveList(updated, playlistKey(plain), '')[1].lists, []);
  assert.equal(parseMode('constructor'), 'manual');
});
test('automatic folders follow a strict majority as playlists change', () => {
  const list = { id: '1', songs: [a, b, song(3, { language: 'Tamil', source: 'youtube' })] };
  const group = (mode) => [...groupPlaylists([list], [], mode).groups.values()][0].name;
  assert.equal(group('language'), 'Hindi');
  assert.equal(group('artist'), 'Mixed');
  assert.equal(group('source'), 'JioSaavn');
  list.songs = [a, { ...a, id: 'other' }, c];
  assert.equal(group('artist'), 'Artist 1');
  list.songs = [];
  assert.equal(group('source'), 'Empty');
});
test('streaks handle calendar boundaries, multiple listens per day, a grace day, gaps and leap day', () => {
  const years = {};
  const record = (y, m, d) => (years[y] = addYearPlay(years[y], a, 30, new Date(y, m - 1, d)));
  record(2026, 12, 30);
  record(2026, 12, 31);
  record(2027, 1, 1);
  record(2027, 1, 1);
  assert.deepEqual(streaks(years, new Date(2027, 0, 1)), { current: 3, longest: 3, today: true });
  assert.equal(streaks(years, new Date(2027, 0, 2)).current, 3);
  assert.equal(streaks(years, new Date(2027, 0, 3)).current, 0);
  record(2028, 2, 28);
  record(2028, 2, 29);
  record(2028, 3, 1);
  record(2028, 3, 2);
  assert.equal(streaks(years, new Date(2028, 2, 2)).current, 4);
  assert.equal(getMonth(years[2027], 0).days[1], 2);
});
test('monthly rankings stay bounded, preserve old totals and do not count checkpoints twice', () => {
  const date = new Date(2027, 1, 4);
  const prior = addYearPlay(undefined, a, 32, date);
  delete prior.details;
  assert.ok(isYear(prior));
  assert.equal(getMonth(prior, 1), undefined);
  let year = addYearPlay(prior, b, 30, date);
  year = addYearPlay(year, b, 55, date, false);
  const month = getMonth(year, 1);
  assert.equal(month.plays, 1);
  assert.equal(month.seconds, 85);
  assert.equal(year.months[1], 117);
  assert.equal(month.days[4], 1);
  for (let i = 0; i < 60; i++) year = addYearPlay(year, song(i), 45, date);
  assert.equal(Object.keys(getMonth(year, 1).songs).length, 20);
  assert.equal(Object.keys(getMonth(year, 1).artists).length, 20);
});
test('late favorites enter monthly song and artist rankings after reload, even at capacity', () => {
  const date = new Date(2027, 4, 1);
  let year;
  for (let i = 1; i <= 220; i++) year = addYearPlay(year, song(i), 30, date);
  const before = getMonth(year, 4);
  assert.equal(Object.keys(before.otherSongs).length, 130);
  assert.equal(Object.keys(before.otherArtists).length, 80);
  assert.equal(before.songs.saavn_220, undefined);
  assert.equal(before.otherSongs.saavn_220, 1);
  for (let i = 0; i < 3; i++) year = addYearPlay(JSON.parse(JSON.stringify(year)), song(220), 30, date);
  const after = getMonth(year, 4);
  assert.equal(after.songs.saavn_220.n, 4);
  assert.equal(after.artists.artist_220.n, 4);
  assert.equal(after.otherSongs.saavn_220, undefined);
  assert.equal(after.otherArtists.artist_220, undefined);
  assert.equal(before.otherSongs.saavn_220, 1);
  assert.equal(after.plays, 223);
  assert.equal(after.days[1], 223);
});
test('preparation follows repeat and shuffle without choosing the active occurrence', () => {
  assert.equal(advanceIndex(4, 1, 'none', false), 2);
  assert.equal(advanceIndex(4, 3, 'all', false), 0);
  assert.equal(advanceIndex(4, 3, 'none', false), null);
  assert.equal(advanceIndex(4, 1, 'one', true), null);
  assert.equal(
    advanceIndex(4, 1, 'none', true, () => 0.49),
    2,
  );
  assert.equal(
    advanceIndex(4, 1, 'none', true, () => 0),
    0,
  );
  const prefs = { gapless: true, online: true, following: false, saveData: false, crossfade: 0 };
  const url = (override = {}) => preloadURL(a, b, 'Auto', { ...prefs, ...override });
  assert.equal(url(), 'fixture-2');
  assert.equal(url({ gapless: false, crossfade: 2 }), 'fixture-2');
  for (const guard of [{ gapless: false }, { saveData: true }, { following: true }, { online: false }])
    assert.equal(url(guard), '');
  assert.equal(preloadURL(a, song(1, { source: 'youtube' }), 'Auto', prefs), '');
});
test('overlap waits for ready audio and adapts to short songs, playback speed and delayed callbacks', () => {
  const out = { duration: 40, currentTime: 35, playbackRate: 2 };
  const next = { duration: 60, readyState: 3 };
  assert.equal(overlapMs(3, out, next), 2500);
  assert.equal(overlapMs(3, out, { ...next, readyState: 1 }), 0);
  assert.equal(overlapMs(3, out, { ...next, duration: 4 }), 0);
  assert.equal(overlapMs(3, { ...out, currentTime: 39 }, next), 500);
  assert.equal(overlapMs(0, out, next), 0);
  assert.equal(overlapMs(3, { ...out, currentTime: 40 }, next), 0);
});
