import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findExact, parseSong, songHash, songRef, roomId } from '../src/domain/invites.ts';

const track = { id: 'AB-12', name: 'One + Two & तीन', source: 'youtube', downloadUrl: [{ url: 'private' }] };
test('song links only round trip identity, even with unicode and query delimiters', () => {
  const link = songHash(track);
  assert.equal(link.includes('private'), false);
  assert.deepEqual(parseSong(link), songRef(track));
  assert.equal(parseSong(link.replace('youtube', 'unknown')), null);
  assert.equal(parseSong('#/song?source=saavn&id=..%2Fsecret&name=x'), null);
  assert.equal(roomId('#/room/abcdefghijklmnopqrst'), 'abcdefghijklmnopqrst');
  assert.equal(roomId('#/room/abcde/other'), undefined);
});
test('exact lookup rejects a similar name and the same ID on another service', async () => {
  const other = [
    { ...track, id: '2' },
    { ...track, source: 'saavn' },
  ];
  assert.equal(await findExact(track, async () => other), null);
  assert.equal(await findExact(track, async () => [...other, track]), track);
});
