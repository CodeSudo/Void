import assert from 'node:assert/strict';
import test from 'node:test';
import { lyricSearch } from '../api/lyric-search.js';
import { LyricIndex, matchedSongs } from '../src/catalog/lyricIndex.ts';

test('the session index handles plain and timed text, multiple scripts and private sessions', () => {
  const index = new LyricIndex();
  const song = { id: 's', name: 'Test recording', primaryArtists: 'Sample' };
  index.remember(song, { status: 'plain', plain: 'Sample fixture phrase' });
  assert.equal(index.find('fixture PHRASE').length, 1);
  index.remember(song, {
    status: 'synced',
    lines: [
      { t: 0, text: 'कुमार' },
      { t: 1, text: 'सानू' },
    ],
  });
  const result = index.find('kumar sanu');
  assert.deepEqual(result, [{ name: 'Test recording', artist: 'Sample' }]);
  assert.equal(index.find('fixture').length, 0);
  assert.equal(new LyricIndex().find('kumar').length, 0);
  assert.deepEqual(matchedSongs(result, [null, result[0], {}, { artist: 'Test', name: 42 }]), result);
});
const send = async (handler, req = {}) => {
  const res = {
    status(value) {
      this.code = value;
      return this;
    },
    setHeader() {},
    end() {},
    json(data) {
      this.data = data;
    },
  };
  await handler(
    { method: 'POST', headers: { authorization: 'Bearer fixture' }, body: { phrase: 'Test data only' }, ...req },
    res,
  );
  return res;
};
test('online phrase search returns track metadata only, authenticates first and limits bursts', async () => {
  let calls = 0;
  const handler = lyricSearch({
    apiKey: 'fixture-key',
    verify: async (token) => (token === 'fixture' ? 'sample' : null),
    request: async (url) => {
      calls++;
      const endpoint = new URL(url);
      assert.equal(endpoint.searchParams.get('q_lyrics'), 'Test data only');
      assert.equal(endpoint.searchParams.get('apikey'), 'fixture-key');
      return Response.json({
        message: {
          header: { status_code: 200 },
          body: { track_list: [null, { track: { track_name: 'Demo', artist_name: 'Artist', extra: 'omitted' } }] },
        },
      });
    },
  });
  assert.equal((await send(handler, { headers: {} })).code, 401);
  assert.equal((await send(handler, { headers: { authorization: 'Bearer invalid' } })).code, 401);
  assert.equal((await send(handler, { method: 'GET' })).code, 405);
  assert.equal((await send(handler, { body: { phrase: 'x'.repeat(161) } })).code, 400);
  assert.equal(calls, 0);
  assert.deepEqual((await send(handler)).data, { available: true, tracks: [{ name: 'Demo', artist: 'Artist' }] });
  for (let i = 1; i < 12; i++) await send(handler);
  assert.equal((await send(handler)).code, 429);
  assert.equal(calls, 12);
});
test('unconfigured and failing online indexes expose no secrets or provider errors', async () => {
  assert.deepEqual((await send(lyricSearch({ apiKey: '' }))).data, { available: false, tracks: [] });
  const fail = lyricSearch({
    apiKey: 'secret',
    verify: async () => 'sample',
    request: async () => {
      throw Error('secret');
    },
  });
  const res = await send(fail);
  assert.equal(res.code, 502);
  assert.equal(res.data, undefined);
});
