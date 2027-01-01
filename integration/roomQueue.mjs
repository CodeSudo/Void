import assert from 'node:assert/strict';
import { assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  deleteField,
  doc,
  FieldPath,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { roomEdit } from '../src/domain/roomEdits.ts';
import { emptyBoard, readBoard } from '../src/domain/roomQueue.ts';

export async function checkRoomQueue(env, owner, guest, second, anon) {
  const path = 'listeningRooms/socialroom1234567890';
  const here = (db) => doc(db, path);
  const change = (db, key, value) => updateDoc(here(db), { ['social.' + key]: value });
  const edit = (db, uid, action) =>
    runTransaction(db, async (tx) => {
      const snap = await tx.get(here(db));
      const patch = roomEdit(snap.data(), uid, action, serverTimestamp());
      tx.update(here(db), new FieldPath(...patch.field), patch.value ?? deleteField());
    });
  const song = { id: 'a', name: 'Room song', source: 'saavn' };
  const next = { id: 'b', name: 'Next', source: 'youtube' };
  const request = { id: 'c', name: 'Song request', source: 'saavn' };
  const base = { ...song, ownerUid: 'owner', playing: false, position: 1, speed: 1, updatedAt: serverTimestamp() };
  const board = emptyBoard([next]);
  await assertFails(setDoc(here(owner), { ...base, social: board }));
  await assertSucceeds(setDoc(here(owner), base));
  await assertFails(updateDoc(here(guest), { social: board }));
  await assertFails(
    updateDoc(here(owner), { social: { ...board, upcoming: [{ ...next, downloadUrl: ['bad'] }] } }),
  );
  await assertSucceeds(edit(owner, 'owner', { type: 'enable', upcoming: [next] }));
  await assertFails(change(guest, 'accepting', false));
  await assertFails(change(guest, 'upcoming', []));
  await assertFails(change(owner, 'upcoming', [next, next, next, next]));
  await assertFails(change(owner, 'upcoming', [{ ...next, image: 'hidden' }]));
  await assertSucceeds(change(owner, 'upcoming', [song, next]));
  await assertFails(change(anon, 'requests.anon', { ...song, at: serverTimestamp() }));
  await assertFails(change(guest, 'requests.visitor', { ...song, at: serverTimestamp() }));
  await assertFails(change(guest, 'requests.editor', { ...song, downloadUrl: 'bad', at: serverTimestamp() }));
  await assertFails(change(guest, 'requests.editor', { ...song, at: 0 }));
  await assertFails(change(guest, 'requests.editor', { ...song, source: 'unsupported', at: serverTimestamp() }));
  await assertSucceeds(edit(guest, 'editor', { type: 'request', song: request }));
  await assertFails(change(second, 'requests.editor', deleteField()));
  await assertFails(change(guest, 'requests.editor', { ...next, at: serverTimestamp() }));
  const read = async () => (await getDoc(here(guest))).data();
  const before = await read();
  const entry = readBoard(before.social, 'visitor', song).requests[0];
  assert.equal(entry.song.name, request.name);
  const vote = { target: 'editor', at: before.social.requests.editor.at };
  await assertFails(change(second, 'votes.editor', vote));
  await assertFails(change(second, 'votes.visitor', { ...vote, at: 0 }));
  await assertFails(change(second, 'votes.visitor', { ...vote, target: 'nobody' }));
  await assertFails(updateDoc(here(second), { 'social.votes.visitor': vote, playing: true }));
  await assertFails(updateDoc(here(second), { 'social.votes.visitor': vote, updatedAt: serverTimestamp() }));
  await assertFails(change(guest, 'reactions.editor', { track: 'saavn:a', code: 'fake' }));
  await assertFails(change(guest, 'reactions.editor', { track: 'saavn:c', code: 'fire' }));
  await assertFails(change(guest, 'reactions.visitor', { track: 'saavn:a', code: 'fire' }));
  await assertSucceeds(edit(second, 'visitor', { type: 'vote', entry }));
  await assertSucceeds(edit(guest, 'editor', { type: 'react', track: 'saavn:a', code: 'fire' }));
  const reacting = await read();
  assert.ok(reacting.updatedAt.isEqual(before.updatedAt), 'guests cannot extend the heartbeat');
  assert.equal(readBoard(reacting.social, 'visitor', song).requests[0].votes, 1);
  assert.equal(readBoard(reacting.social, 'visitor', song).counts.fire, 1);
  await assertSucceeds(updateDoc(here(owner), { ...base, ...next, position: 3, updatedAt: serverTimestamp() }));
  assert.equal(readBoard((await read()).social, 'visitor', next).counts.fire, 0);
  await assertSucceeds(edit(owner, 'owner', { type: 'accepting', value: false }));
  await assertFails(change(second, 'requests.visitor', { ...song, at: serverTimestamp() }));
  await assertSucceeds(edit(guest, 'editor', { type: 'remove', entry }));
  await assertSucceeds(edit(owner, 'owner', { type: 'accepting', value: true }));
  await assertSucceeds(edit(guest, 'editor', { type: 'request', song: request }));
  const replacement = readBoard((await read()).social, 'visitor', next).requests[0];
  assert.equal(replacement.votes, 0);
  await assert.rejects(edit(owner, 'owner', { type: 'remove', entry }), /request has changed/);
  await assertSucceeds(edit(owner, 'owner', { type: 'remove', entry: replacement }));
  await assertFails(updateDoc(here(guest), { social: deleteField() }));
  await assertSucceeds(edit(owner, 'owner', { type: 'disable' }));
  assert.equal((await read()).social, undefined);
  await assertFails(change(guest, 'requests.editor', { ...song, at: serverTimestamp() }));
  // Seed a full board in one emulator write, then exercise the rules as real participants.
  const full = (count, value) => Object.fromEntries(Array.from({ length: count }, (_, i) => ['user' + i, value]));
  const date = new Date();
  const target = { target: 'user0', at: date };
  const reaction = { track: 'youtube:b', code: 'heart' };
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(here(ctx.firestore()), {
      social: {
        ...board,
        requests: full(30, { ...request, at: date }),
        votes: { ...full(99, target), editor: target },
        reactions: { ...full(99, reaction), editor: reaction },
      },
    });
  });
  await assertFails(change(second, 'requests.visitor', { ...song, at: serverTimestamp() }));
  await assertFails(change(second, 'votes.visitor', target));
  await assertFails(change(second, 'reactions.visitor', reaction));
  await assertSucceeds(change(guest, 'votes.editor', { ...target, target: 'user1' }));
  await assertSucceeds(change(guest, 'reactions.editor', { ...reaction, code: 'dance' }));
  await assertSucceeds(change(owner, 'requests.user2', deleteField()));
  await assertSucceeds(change(second, 'requests.visitor', { ...song, at: serverTimestamp() }));

  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(here(ctx.firestore()), { social: board, updatedAt: new Date(Date.now() - 180000) });
  });
  await assertFails(getDoc(here(guest)));
  await assertFails(change(guest, 'requests.editor', { ...song, at: serverTimestamp() }));
  await assertFails(change(guest, 'reactions.editor', { track: 'youtube:b', code: 'heart' }));
  await assertSucceeds(deleteDoc(here(owner)));
  console.log('PASS – shared queue, host moderation, votes, reactions, stale requests and room expiry');
}
