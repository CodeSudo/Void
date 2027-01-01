import { parseBroadcast, positionAt } from '../src/domain/room.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findExact, parseSong, songHash, songRef, roomId } from '../src/domain/invites.ts';

const track = { id: 'AB-12', name: 'One + Two & तीन', source: 'youtube', downloadUrl: [{ url: 'private' }] };
test('song links only round trip identity, even with unicode and query delimiters', () => {
  const link = songHash(track);
  assert.equal(link.includes('private'), false);
  assert.deepEqual(parseSong(link), songRef(track));
  assert.doesNotMatch(link, /youtube|saavn/i);
  assert.equal(parseSong(link.replace('ref=2.', 'ref=9.')), null);
  assert.deepEqual(parseSong('#/song?source=youtube&id=old&name=Old'), {
    source: 'youtube',
    id: 'old',
    name: 'Old',
  });
  assert.deepEqual(parseSong(songHash({ ...track, source: 'saavn' })), songRef({ ...track, source: 'saavn' }));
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

test('room progress accounts for speed and network time, pauses, and stays within the track duration', () => {
  const event = parseBroadcast(
    { ...songRef(track), speed: 1.5, position: 12, playing: true, updatedAt: { toMillis: () => 1000 } },
    3000,
  );
  assert.equal(positionAt(event, 180, 3000), 15);
  assert.equal(positionAt({ ...event, playing: false }, 180, 3000), 12);
  assert.equal(positionAt(event, 13, 3000), 12.9);
  assert.equal(positionAt(event, 0, 0), 12);
  assert.equal(parseBroadcast(event, 122000), null);
  assert.equal(parseBroadcast({ ...event, position: -1 }, 3000), null);
  assert.equal(parseBroadcast({ ...event, speed: 4 }, 3000), null);
  assert.equal(parseBroadcast({ ...event, source: 'unexpected' }, 3000), null);
});
