import { savedCovers } from '../src/offline/artwork.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { previewChanges, newTracks, removalState } from '../src/offline/changes.ts';
import { distinctSections } from '../src/catalog/homeSections.ts';
import { saveAudio } from '../src/offline/deviceStore.ts';

test('offline album edits preserve other albums and replay by album ID', () => {
  const album = { id: 'one', name: 'Album', type: 'album' };
  const another = { ...album, id: 'two' };
  const pending = [
    { change: { kind: 'album', album, saved: true } },
    { change: { kind: 'album', album: another, saved: true } },
    { change: { kind: 'album', album, saved: false } },
  ];
  const edited = previewChanges({ liked: [], followed: [], playlists: [] }, pending);
  assert.deepEqual(edited.albums, [another]);
  assert.deepEqual(previewChanges(edited, pending), edited);
});

const a = { id: '1', name: 'A', source: 'saavn' },
  b = { id: '1', name: 'B', source: 'youtube' },
  c = { id: '3', name: 'C', source: 'youtube' };
const base = { liked: [a], followed: [], playlists: [{ id: 'existing', name: 'Original', songs: [a, b, a] }] };
const remove = { kind: 'remove', id: 'existing', track: a, index: 2, occurrences: 2 };
test('offline edits replay in order, preserve distinct providers and never overwrite the original', () => {
  const pending = [
    { kind: 'like', track: a, liked: false },
    { kind: 'like', track: b, liked: true },
    { kind: 'create', id: 'new', name: 'New', songs: [c] },
    { kind: 'add', id: 'new', songs: [a, b, b, c] },
    remove,
  ].map((change, key) => ({ change, key, uid: 'owner' }));
  const result = previewChanges(base, pending);
  assert.deepEqual(result.liked, [b]);
  assert.deepEqual(
    result.playlists.map((p) => p.songs),
    [
      [a, b],
      [c, a, b],
    ],
  );
  assert.deepEqual(previewChanges(result, pending), result);
  assert.deepEqual(base.playlists[0].songs, [a, b, a]);
  assert.deepEqual(newTracks([a], [b, b, a, c]), [b, c]);
});
test('a stale offline removal never deletes a replacement or another copy on replay', () => {
  assert.equal(removalState([a, b, a], remove), 'ready');
  assert.equal(removalState([a, b], remove), 'already-removed');
  assert.equal(removalState([a, a, c], remove), 'conflict');
  assert.equal(removalState([a, b, a, a], remove), 'conflict');
});
test('Home deduplicates the feature and repeated rows without collapsing different providers or types', () => {
  const album = { ...a, type: 'album' };
  const sections = [
    { id: 'x', items: [a, b, album] },
    { id: 'y', items: [a, b] },
    { id: 'z', items: [c, c] },
  ];
  const rows = distinctSections(sections, a);
  assert.deepEqual(
    rows.map((row) => row.items),
    [[b, album], [c]],
  );
  assert.equal(sections[0].items.length, 3);
});
test('artwork preparation is limited, deduplicated and skips streams and unfamiliar hosts', () => {
  const cover = 'https://c.saavncdn.com/tiles/album.JPG';
  const video = 'https://i.ytimg.com/vi/id/hqdefault.jpg';
  const copy = {
    ...base,
    liked: [
      { ...a, image: [{ url: cover }] },
      { ...b, image: 'https://c.saavncdn.com/track.mp3' },
      { ...a, image: 'https://c.saavncdn.com.unrelated.test/art.jpg' },
      { ...a, image: 'https://c.saavncdn.com@unrelated.test/art.jpg' },
      { ...a, image: cover },
    ],
    playlists: [{ ...base.playlists[0], songs: [{ ...b, image: video }] }],
  };
  assert.deepEqual(savedCovers(copy), [cover, video]);
  const many = Array.from({ length: 10000 }, (_, i) => ({ ...a, image: cover + '?id=' + i }));
  assert.equal(
    savedCovers({
      ...copy,
      liked: many,
      playlists: Array.from({ length: 10 }, (_, i) => ({
        ...base.playlists[0],
        songs: many.slice(i * 4, i * 4 + 4),
      })),
      followed: many,
    }).length,
    16,
  );
});
test('offline audio accepts files only and never treats a streaming URL as a file', () => {
  assert.throws(() => saveAudio('x', 'https://example.test/song.mp3'));
  assert.throws(() => saveAudio('x', new File(['data'], 'a.txt', { type: 'text/plain' })));
  assert.throws(() => saveAudio('x', new File([], 'empty.mp3', { type: 'audio/mpeg' })));
});
function worker() {
  const handlers = {};
  const cached = [];
  const cache = {
    keys: async () => [],
    put: async (req) => cached.push(req.url),
    addAll: async (requests) => cached.push(...requests.map((req) => req.url)),
  };
  const root = 'https://void.test/';
  const self = {
    registration: { scope: root },
    location: new URL(root),
    addEventListener: (type, fn) => (handlers[type] = fn),
  };
  const caches = {
    open: async () => cache,
    match: async (request) => cached.find((url) => url === (request.url || request)),
  };
  const fetch = async () => new Response('cover', { headers: { 'content-type': 'image/png' } });
  runInNewContext(readFileSync('scripts/sw.js', 'utf8'), {
    self,
    caches,
    fetch,
    URL,
    Request,
    revision: 'test',
    assets: ['index.html', 'app.js', 'player.js'],
  });
  async function request(url, destination, headers = {}, mode = 'no-cors') {
    let response, lifetime;
    handlers.fetch({
      request: { url, destination, mode, headers: new Headers(headers), method: 'GET' },
      respondWith: (value) => (response = value),
      waitUntil: (value) => (lifetime = value),
    });
    await lifetime;
    return response;
  }
  return { cached, request, install: () => new Promise((resolve) => handlers.install({ waitUntil: resolve })) };
}
test('worker precaches shell and serves navigation with query strings without caching private responses', async () => {
  const { cached, request, install } = worker();
  await install();
  assert.equal(
    await request('https://void.test/?launch=1', 'document', {}, 'navigate'),
    'https://void.test/index.html',
  );
  assert.equal(await request('https://void.test/player.js', 'script'), 'https://void.test/player.js');
  assert.equal(await request('https://void.test/api/home', '', {}, 'navigate'), undefined);
  assert.equal(
    await request('https://void.test/app.js', 'script', { Authorization: 'Bearer example' }),
    undefined,
  );
  assert.equal(await request('https://i.ytimg.com/vi/id/file.jpg', 'image', { Range: 'bytes=0-' }), undefined);
  assert.equal(await request('https://i.ytimg.com/vi/id/file.jpg', 'audio'), undefined);
  assert.equal(await request('https://cdn.saavncdn.com.other.test/file.jpg', 'image'), undefined);
  assert.equal(await request('https://cdn.saavncdn.com/audio.mp3', 'audio'), undefined);
  const url = 'https://cdn.saavncdn.com/cover.jpg';
  await request(url, 'image');
  assert.equal(cached.length, 4);
  assert.equal(cached.at(-1), url);
});
