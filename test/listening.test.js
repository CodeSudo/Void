import test from 'node:test';
import assert from 'node:assert/strict';
import { credit, sameTrack, playableTime, unavailable, reorder } from '../src/domain/tracks.ts';
import { loadResume, saveResume, clearResume } from '../src/domain/userdata.ts';
import { searchCatalog } from '../src/catalog/catalog.ts';

test('uses artist credits from multiple providers without turning years into artist links', () => {
  assert.equal(credit({ artists: { primary: [{ name: 'A' }, { name: 'B' }] }, year: 2020 }), 'A, B');
  assert.equal(credit({ artist: { name: 'Solo' } }), 'Solo');
  assert.equal(credit({ primaryArtists: 'YouTube Artist', channelName: 'Solo' }), 'Solo');
  assert.equal(credit({ subtitle: '2012', year: '2012' }), '');
  assert.equal(credit({ artists: ['One', 'Two'] }), 'One, Two');
});

test('identical provider IDs are not interchangeable', () => {
  assert.ok(sameTrack({ id: 3 }, { id: '3', source: 'saavn' }));
  assert.ok(!sameTrack({ id: 3 }, { id: 3, source: 'itunes' }));
});

const clip = { id: 'sample', source: 'itunes', downloadUrl: [{ url: 'fixture' }], duration: 3600 };
test('previews never advertise the full recording as the playable duration', () => {
  assert.equal(playableTime(clip), 0);
  assert.equal(playableTime({ ...clip, previewDuration: 30 }), 30);
  assert.equal(playableTime({ ...clip, source: 'qobuz' }), 0);
  assert.equal(playableTime({ duration: '121' }), 121);
  assert.ok(unavailable({ ...clip, downloadUrl: [] }));
  assert.ok(unavailable({ ...clip, downloadUrl: [{ url: '' }] }));
});

test('restoring a queue respects the preview end and clearing removes the saved session', () => {
  const saved = new Map();
  const store = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
  const queue = [{ ...clip, previewDuration: 29.7 }];
  saveResume('u', { queue, qIndex: 0, position: 28 }, store);
  assert.equal(loadResume('u', store).position, 0);
  assert.equal(loadResume('u', store).queue[0].previewDuration, 29.7);
  clearResume('u', store);
  assert.equal(loadResume('u', store), null);
});

test('all queue moves retain the current occurrence, even with duplicate track IDs', () => {
  const items = Object.freeze([{ id: 5 }, { id: 7 }, { id: 5 }, { id: 9 }]);
  for (const i of items.keys()) for (const from of items.keys()) for (const to of items.keys()) {
    const { queue, index } = reorder(items, i, from, to);
    assert.equal(queue[index], items[i]);
    assert.equal(queue[to], items[from]);
    assert.equal(queue.length, items.length);
  }
  assert.equal(reorder(items, 1, -1, 2).queue, items);
});

test('a failed catalog section does not discard working sections', async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.signal, signal);
    assert.ok(url.endsWith('query=A%20%26%20B'));
    if (url.includes('/artists?')) return { ok: false };
    return { ok: true, json: async () => ({ data: { results: url.includes('/songs?') ? [{ id: '1' }] : [] } }) };
  });
  const data = await searchCatalog('saavn', 'A & B', signal, { API_BASE: '' });
  assert.deepEqual(data.missing, ['artists']);
  assert.deepEqual(data.songs, [{ id: '1' }]);
  assert.deepEqual(data.albums, []);
});

test('distinguishes provider failures and invalid payloads from zero matches', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ error: 'offline' }) }));
  await assert.rejects(searchCatalog('saavn', 'sample', undefined, { API_BASE: '' }));
  const APIs = { test: { search: async () => ({}) } };
  await assert.rejects(searchCatalog('test', 'sample', undefined, { APIs }));
  APIs.test.search = async () => [];
  assert.deepEqual(await searchCatalog('test', 'sample', undefined, { APIs }), { songs: [] });
});
