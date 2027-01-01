import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBoard, preview, readBoard, requestIssue } from '../src/domain/roomQueue.ts';
import { roomEdit } from '../src/domain/roomEdits.ts';

const a = { id: 'a', source: 'saavn', name: 'One' };
const b = { id: 'b', source: 'youtube', name: 'Two' };
const c = { id: 'c', source: 'saavn', name: 'Three' };
const room = {
  ...a,
  ownerUid: 'host',
  social: {
    ...emptyBoard([c]),
    requests: { u: { ...a, at: 1 }, v: { ...b, at: 2 } },
    votes: { w: { target: 'v', at: 2 }, u: { target: 'u', at: 0 } },
    reactions: { v: { track: 'saavn:a', code: 'fire' }, w: { track: 'youtube:a', code: 'heart' } },
  },
};

test('room preview only contains the next three song identities', () => {
  const tracks = [a, b, c, a, b].map((track) => ({
    ...track,
    downloadUrl: [{ url: 'private' }],
    image: 'private',
    artistId: 123,
  }));
  assert.deepEqual(preview(tracks, 0), [b, c, a]);
  assert.deepEqual(preview(tracks, -1), []);
  assert.deepEqual(preview(tracks, 4), []);
  assert.deepEqual(preview([a, { ...b, id: 'not valid/id' }], 0), []);
});
test('room votes rank requests, ignore stale timestamps and break ties by request time', () => {
  const board = readBoard(room.social, 'w', a);
  assert.deepEqual(
    board.requests.map((r) => [r.uid, r.votes, r.voted]),
    [
      ['v', 1, true],
      ['u', 0, false],
    ],
  );
  assert.deepEqual(
    readBoard({ ...room.social, votes: {} }, 'w', a).requests.map((r) => r.uid),
    ['u', 'v'],
  );
  assert.equal(board.counts.fire, 1);
  assert.equal(board.counts.heart, 0);
  assert.equal(readBoard(room.social, 'v', a).mine, 'fire');
  assert.equal(readBoard(room.social, 'v', b).counts.fire, 0);
  assert.equal(readBoard(null, 'v', a), null);
});
test('requests, votes and reactions are reversible and scoped to the listener', () => {
  const board = readBoard(room.social, 'w', a);
  const [entry, other] = board.requests;
  assert.deepEqual(roomEdit(room, 'w', { type: 'vote', entry }), { field: ['social', 'votes', 'w'] });
  assert.deepEqual(roomEdit(room, 'w', { type: 'vote', entry: other }), {
    field: ['social', 'votes', 'w'],
    value: { target: 'u', at: 1 },
  });
  assert.deepEqual(roomEdit(room, 'v', { type: 'react', track: 'saavn:a', code: 'fire' }), {
    field: ['social', 'reactions', 'v'],
  });
  assert.throws(() => roomEdit(room, 'v', { type: 'react', track: 'youtube:a', code: 'fire' }), /changed/);
  assert.throws(() => roomEdit(room, 'u', { type: 'remove', entry }), /host/);
  assert.throws(() => roomEdit(room, 'host', { type: 'remove', entry: { ...entry, at: 3 } }), /changed/);
  assert.throws(() => roomEdit(room, 'u', { type: 'accepting', value: false }), /host/);
  assert.deepEqual(roomEdit(room, 'host', { type: 'disable' }), { field: ['social'] });
  assert.deepEqual(roomEdit(room, 'v', { type: 'remove', entry }), { field: ['social', 'requests', 'v'] });
});
test('one request per account, duplicate guards and paused requests use the latest board', () => {
  const board = readBoard(room.social, 'w', a);
  const next = { id: 'new', name: 'Song', source: 'saavn' };
  assert.match(requestIssue(board, 'v', next), /Withdraw/);
  assert.match(requestIssue(board, 'w', c), /up next/);
  assert.match(requestIssue(board, 'w', b), /Already requested/);
  assert.match(requestIssue({ ...board, accepting: false }, 'w', next), /paused/);
  assert.equal(requestIssue(board, 'w', { ...b, source: 'saavn' }), '');
  const patch = roomEdit(
    room,
    'listener.a',
    { type: 'request', song: { ...next, downloadUrl: [{ url: 'private' }] } },
    123,
  );
  assert.deepEqual(patch, { field: ['social', 'requests', 'listener.a'], value: { ...next, at: 123 } });
});
