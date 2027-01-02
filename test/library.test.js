import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterLibrary, historyKey, readList, recentKey,
  rememberSearch, validSong, withoutOccurrence, writeSetting,
} from '../src/library/library.ts';
import { distinctPlays, previousPlays } from '../src/library/playHistory.ts';
import { audioSource } from '../src/domain/tracks.ts';
import { loadResume, saveResume } from '../src/domain/userdata.ts';

const sample = { id: 42, name: 'Northbound', primaryArtists: 'Éva &amp; Co' };
const second = { id: 'b', name: 'At Dawn', artist: { name: 'The Quartet' } };

function cache() {
  const map = new Map();
  return {
    getItem: key => map.get(key),
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key),
  };
}

test('searches, listening history and restored queues stay scoped to their owner', () => {
  const store = cache();
  store.setItem('musiq_history', JSON.stringify([second]));
  store.setItem('void_recent', '["unattributed"]');
  writeSetting(historyKey('alice'), JSON.stringify([sample]), store);
  writeSetting(recentKey('alice'), '["north"]', store);
  saveResume('alice', { queue: [sample], qIndex: 0 }, store);
  assert.deepEqual(readList(historyKey('bob'), validSong, store), []);
  assert.deepEqual(readList(recentKey('bob'), Boolean, store), []);
  assert.equal(loadResume('bob', store), null);
  assert.deepEqual(readList(historyKey('alice'), validSong, store), [sample]);
  assert.deepEqual(readList(recentKey('alice'), Boolean, store), ['north']);
  assert.equal(loadResume('alice', store).queue[0].name, sample.name);
  writeSetting(recentKey('bob'), '["bob"]', store);
  writeSetting(recentKey('alice'), null, store);
  assert.deepEqual(readList(recentKey('bob'), Boolean, store), ['bob']);
  assert.deepEqual(readList(recentKey('alice'), Boolean, store), []);
});

test('bad or unavailable local storage leaves the library usable', () => {
  const store = cache();
  for (const value of ['{bad', '{}', 'null', '[null,{}]']) {
    store.setItem('test', value);
    assert.deepEqual(readList('test', validSong, store), []);
  }
  const fail = () => { throw new Error('disabled'); };
  assert.deepEqual(readList('test', validSong, { getItem: fail }), []);
  assert.doesNotThrow(() => writeSetting('test', 'data', { setItem: fail }));
});

test('early plays are merged ahead of saved cloud history and retain provider identity', () => {
  const otherProvider = { ...sample, source: 'youtube' };
  const newer = { ...sample, name: 'Updated', id: '42' };
  const existing = Object.freeze([second, sample, otherProvider]);
  assert.deepEqual(distinctPlays(previousPlays([newer, ...existing])), [newer, second, otherProvider]);
  assert.deepEqual(distinctPlays(previousPlays(existing)), existing);
  const many = Array.from({ length: 25 }, (_, id) => ({ id, name: 'Track ' + id }));
  assert.deepEqual(distinctPlays(previousPlays([second, ...many])), [second, ...many]);
});

test('repeat searches rise to the top and do not fill the list with duplicates', () => {
  const recent = Array.from({ length: 8 }, (_, i) => 'song ' + i);
  assert.deepEqual(rememberSearch(recent, '  SONG 7  '), ['SONG 7', ...recent.slice(0, 7)]);
  assert.deepEqual(rememberSearch(recent, 'new'), ['new', ...recent.slice(0, 7)]);
  assert.equal(rememberSearch(recent, '   '), recent);
});

test('library matches song titles and artists without changing the play order', () => {
  const items = Object.freeze([second, sample, { ...sample, id: 'c', name: 'North Star' }]);
  assert.deepEqual(filterLibrary(items, '  eva NORTH '), items.slice(1));
  assert.deepEqual(filterLibrary(items, 'quartet dawn'), [second]);
  assert.deepEqual(filterLibrary(items, 'Éva & Co'), items.slice(1));
  assert.deepEqual(filterLibrary(items, 'not found'), []);
  assert.equal(filterLibrary(items, ''), items);
});

test('playlist search finds tracks inside a playlist and handles empty lists', () => {
  const playlists = [{ name: 'Night', songs: [] }, { name: 'Morning', songs: [sample, second] }];
  assert.deepEqual(filterLibrary(playlists, 'night'), [playlists[0]]);
  assert.deepEqual(filterLibrary(playlists, 'quartet'), [playlists[1]]);
  assert.deepEqual(filterLibrary(playlists, 'dawn eva'), []);
});

test('explicit quality takes precedence and unavailable formats fall back safely', () => {
  const low = { quality: '96kbps', url: 'low' };
  const high = { quality: '320kbps', url: 'high' };
  const lossless = { quality: 'lossless', url: 'best' };
  const track = { downloadUrl: [low, high, null] };
  assert.equal(audioSource(track, '96kbps'), low);
  assert.equal(audioSource(track, '320kbps'), high);
  assert.equal(audioSource(track, 'Premium'), high);
  assert.equal(audioSource({ downloadUrl: [low, lossless, high] }, 'Premium'), lossless);
  assert.equal(audioSource({ downloadUrl: [low] }, '320kbps'), low);
  assert.equal(audioSource({}, 'Premium'), undefined);
});

test('removing one occurrence preserves deliberate repeats and refuses a stale index', () => {
  const songs = Object.freeze([sample, second, sample]);
  assert.deepEqual(withoutOccurrence(songs, 2, sample), [sample, second]);
  assert.deepEqual(withoutOccurrence(songs, 0, sample), [second, sample]);
  assert.equal(withoutOccurrence(songs, 1, sample), null);
  assert.equal(withoutOccurrence(songs, 0, { ...sample, source: 'youtube' }), null);
});
