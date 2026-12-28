import assert from 'node:assert/strict';
import test from 'node:test';
import { addYearPlay, calendarDay, countListen, dailyMixes, readSession, sessionData, SYNC_LIMIT } from '../src/library/listening.ts';
import { bestMatch, matchNames, parseSpotify } from '../src/library/spotifyPlaylist.ts';
import { palette } from '../src/ui/themeColors.ts';

const song = (n, fields = {}) => ({
  id: String(n), name: 'Track ' + n, primaryArtists: 'Artist ' + n, duration: 180,
  downloadUrl: [{ url: 'fixture-' + n }], ...fields,
});
const sample = n => Array.from({ length: n }, (_, i) => song(i + 1));
const day = calendarDay(new Date(2026, 1, 28, 23, 59));
const input = { uid: 'one', day, liked: sample(20), history: [song(1)], playlists: [], trending: sample(40), followed: [] };

test('daily mixes stay stable for a user and date, then rotate', () => {
  const original = dailyMixes(input);
  assert.deepEqual(original, dailyMixes(input));
  assert.notDeepEqual(original, dailyMixes({ ...input, day: calendarDay(new Date(2026, 2, 1)) }));
  assert.notDeepEqual(original, dailyMixes({ ...input, uid: 'two' }));
  assert.deepEqual(input.liked, sample(20));
  assert.ok(original.every(m => m.songs.length <= 24));
});

test('mixes prefer familiar artists for discovery, deduplicate and omit unavailable previews', () => {
  const options = { ...input, liked: [song(1), song(1), song(2)], followed: [{ name: 'Artist 9' }],
    playlists: [{ songs: [song(2), song(6)] }],
    trending: [...sample(10), song(11, { source: 'itunes', downloadUrl: [] })] };
  const [daily, revisit, fresh] = dailyMixes(options);
  assert.equal(fresh.songs[0].id, '9');
  assert.deepEqual(revisit.songs.map(s => s.id).sort(), ['2', '6']);
  for (const card of [daily, revisit, fresh]) {
    assert.equal(new Set(card.songs.map(s => s.id)).size, card.songs.length);
    assert.ok(!card.songs.some(s => s.id === '11'));
  }
  const empty = { ...input, liked: [], history: [], trending: [] };
  assert.deepEqual(dailyMixes(empty), []);
  const cold = dailyMixes({ ...empty, trending: sample(5) });
  assert.equal(cold.length, 1);
  assert.equal(cold[0].name, 'Today’s picks');
});

test('a handoff preserves the playing occurrence in a bounded window, including repeats', () => {
  const queue = sample(130);
  queue[116] = queue[115];
  const state = { queue, qIndex: 116, repeatMode: 'one', isShuffle: true, position: 13.9, isPlaying: true };
  const data = sessionData(state, 'device-1', 'Phone', 12345);
  assert.equal(data.queue.length, SYNC_LIMIT);
  assert.equal(data.queue[data.qIndex].id, '116');
  assert.equal(data.queue[data.qIndex + 1].id, '118');
  assert.equal(readSession(data, 'device-1'), null);
  const other = readSession(data, 'device-2');
  assert.equal(other.position, 13);
  assert.equal(other.repeatMode, 'one');
  assert.equal(other.isShuffle, true);
  assert.equal(other.playing, true);
  assert.equal(other.song.id, '116');
  assert.equal(sessionData({ queue: [], qIndex: 0 }, 'id'), null);
});

test('handoff skips malformed data and restarts completed previews', () => {
  const preview = song(1, { source: 'itunes', previewDuration: 30 });
  const data = { queue: [preview], qIndex: 0, writer: 'other', repeatMode: 'bogus', position: 29 };
  assert.equal(readSession(data, 'us').position, 0);
  assert.equal(readSession(data, 'us').repeatMode, 'none');
  assert.equal(readSession({ ...data, position: -50 }, 'us').position, 0);
  for (const invalid of [null, {}, { ...data, qIndex: 1 }, { ...data, queue: sample(61) }, { ...data, queue: [{}] }]) {
    assert.equal(readSession(invalid, 'us'), null);
  }
});

test('pausing, saving and resuming credit seconds only once after the threshold', () => {
  const state = {}, track = song(4), date = new Date(2026, 3, 9);
  const count = (amount, flush = false) => countListen(state, track, amount, date, flush);
  assert.equal(count(18, true), null);
  assert.deepEqual(count(12), { song: track, seconds: 30, countPlay: true, date });
  assert.equal(count(59), null);
  assert.deepEqual(count(1), { song: track, seconds: 60, countPlay: false, date });
  assert.deepEqual(count(8, true), { song: track, seconds: 8, countPlay: false, date });
  assert.equal(count(0, true), null);
  assert.equal(countListen(state, song(4, { source: 'youtube' }), 29, date), null);
  const short = song(3, { source: 'itunes', previewDuration: 30 });
  assert.equal(countListen(state, short, 14, date), null);
  assert.equal(countListen(state, short, 1, date).countPlay, true);
});

test('recaps partition by local year, month and provider and keep per-song play counts', () => {
  const date = new Date(2026, 1, 1);
  const first = addYearPlay(null, song(5), 30, date);
  const next = addYearPlay(first, song(5), 54, date, false);
  const last = addYearPlay(next, song(5, { source: 'youtube' }), 35, new Date(2026, 11, 31));
  assert.deepEqual([last.seconds, last.plays, last.months[1], last.months[11]], [119, 2, 84, 35]);
  assert.equal(Object.keys(last.songs).length, 2);
  assert.equal(Object.values(last.artists)[0].n, 2);
  assert.equal(first.months[1], 30);
  const fresh = addYearPlay(last, song(5), 30, new Date(2027, 0, 1));
  assert.equal(fresh.plays, 1);
  assert.equal(fresh.months[11], 0);
  assert.equal(fresh.months[0], 30);
});

test('theme respects the system, explicit overrides and readable custom accent labels', () => {
  assert.equal(palette('system', 'blue', true).mode, 'dark');
  assert.equal(palette('light', 'coral', true).mode, 'light');
  assert.equal(palette('dark', '#ffffcc', false).text, '#000000');
  assert.equal(palette('dark', '#0a1020', false).text, '#ffffff');
  assert.equal(palette('system', '#0a1020', false).rgb, '10 16 32');
  assert.equal(palette('light', 'constructor', false).color, '#354ecf');
});

test('Spotify JSON extracts only track metadata from multiple playlists and skips episodes', () => {
  const lists = parseSpotify(JSON.stringify({ playlists: [
    { name: 'A', items: [{ track: { trackName: 'Song', artistName: 'Person', trackUri: 'unused' } }, { episode: {} }] },
    { name: 'B', tracks: { items: [{ track: { name: 'Another', artists: [{ name: 'Another artist' }] } }] } },
  ] }));
  assert.deepEqual(lists[0], { name: 'A', songs: [{ title: 'Song', artist: 'Person' }], skipped: 1 });
  assert.equal(lists[1].songs[0].artist, 'Another artist');
  assert.throws(() => parseSpotify('{'), /valid JSON/);
  assert.throws(() => parseSpotify('{"playlists":[]}'), /No tracks/);
});

test('CSV accepts quoted fields, escaped quotes, line breaks and BOM, and preserves large playlist order', () => {
  const [list] = parseSpotify('\ufeffTrack Name,Artist Name(s)\r\n"Hi, ""you""","A\nB"', 'Favorites.csv');
  assert.deepEqual(list.songs, [{ title: 'Hi, "you"', artist: 'A\nB' }]);
  assert.equal(list.name, 'Favorites');
  const parts = parseSpotify('Title;Artist\n' + sample(201).map(s => s.name + ';' + s.primaryArtists).join('\n'));
  assert.deepEqual(parts.map(p => p.songs.length), [200, 1]);
  assert.equal(parts[1].songs[0].title, 'Track 201');
  assert.throws(() => parseSpotify('Unknown,Header\nA,B'), /columns/);
  assert.throws(() => parseSpotify('Title,Artist\n"oops,A'), /quotation/);
});

test('only an exact normalized title and artist are selected automatically', () => {
  const request = { title: 'Déjà vu', artist: 'Artist 2' };
  const result = [song(1, { name: 'Deja Vu' }), song(2, { name: 'Deja Vu Live' }),
    song(2, { name: 'Deja Vu', source: 'itunes', downloadUrl: [] }),
    song(2, { name: 'Deja Vu', source: 'saavn', downloadUrl: [] })];
  assert.equal(bestMatch(request, result), -1);
  assert.equal(bestMatch(request, [...result, song(2, { name: 'Deja Vu!' })]), 4);
});

test('matching caches repeated songs, isolates provider errors and stops after cancellation', async () => {
  const requests = sample(2).map(s => ({ title: s.name, artist: s.primaryArtists }));
  const controller = new AbortController();
  let calls = 0;
  const search = async () => { if (++calls === 2) throw Error('offline'); return sample(2); };
  const progress = [];
  const rows = await matchNames([requests[0], ...requests], search, controller.signal, n => progress.push(n));
  assert.equal(calls, 2);
  assert.deepEqual(progress, [1, 2, 3]);
  assert.deepEqual(rows.map(r => r.selected), [0, 0, -1]);
  assert.equal(rows[2].failed, true);
  assert.equal(await matchNames(requests, search, controller.signal, () => controller.abort()), null);
  assert.equal(calls, 3);
});
