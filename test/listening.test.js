import test from 'node:test';
import assert from 'node:assert/strict';
import { credit, sameTrack, playableTime, unavailable, reorder } from '../src/domain/tracks.ts';
import { loadResume, saveResume, clearResume } from '../src/domain/userdata.ts';
import { createProviders } from '../src/catalog/providers.ts';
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
  assert.ok(!sameTrack({ id: 3 }, { id: 3, source: 'youtube' }));
});

const shortTrack={id:'sample',name:'Short',source:'saavn',downloadUrl:[{url:'fixture'}],duration:29.7};
test('only supported sources play, and songs without direct URLs require a video ID',()=>{
  assert.equal(playableTime({duration:'121'}),121);
  assert.equal(playableTime({duration:-1}),0);
  assert.ok(unavailable({...shortTrack,downloadUrl:[]}));
  assert.ok(unavailable({...shortTrack,downloadUrl:[{url:''}]}));
  assert.ok(unavailable({...shortTrack,source:'retired'}));
  assert.equal(unavailable({...shortTrack,source:'youtube',downloadUrl:[]}),false);
});
test('restoring a queue respects the track end and clearing removes the saved session',()=>{
  const saved = new Map();
  const store = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
  saveResume('u', { queue:[shortTrack], qIndex: 0, position: 28 }, store);
  assert.equal(loadResume('u', store).position, 0);
  assert.equal(loadResume('u', store).queue[0].duration, 29.7);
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
    assert.ok(options.signal instanceof AbortSignal && !options.signal.aborted);
    assert.ok(url.endsWith('query=A%20%26%20B'));
    if (url.includes('/artists?')) return { ok: false };
    return { ok: true, json: async () => ({ data: { results: url.includes('/songs?') ? [{ id: '1', name: 'A & B' }] : [] } }) };
  });
  const data = await searchCatalog('saavn', 'A & B', signal, createProviders('', ''));
  assert.deepEqual(data.missing, ['artists']);
  assert.deepEqual(data.songs, [{ id: '1', name: 'A & B' }]);
  assert.deepEqual(data.albums, []);
});

test('distinguishes provider failures and invalid payloads from zero matches', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ error: 'offline' }) }));
  await assert.rejects(searchCatalog('saavn', 'sample', undefined, createProviders('', '')));
  const APIs = { youtube: { search: async () => ({}) } };
  await assert.rejects(searchCatalog('youtube', 'sample', undefined, APIs));
  APIs.youtube.search = async () => [];
  assert.deepEqual(await searchCatalog('youtube', 'sample', undefined, APIs), { songs: [] });
});
