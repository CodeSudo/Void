import {checkRoomQueue} from './roomQueue.mjs';
import assert from 'node:assert/strict';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, query, where,
  arrayUnion, arrayRemove, serverTimestamp,deleteField, runTransaction, onSnapshot, setLogLevel } from 'firebase/firestore';
import { sessionData, readSession, addYearPlay } from '../src/library/listening.ts';

setLogLevel('error');
function observe(ref, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error('Missing snapshot for ' + ref.path)); }, 7000);
    const stop = onSnapshot(ref, snap => {
      if (predicate(snap.data())) {
        clearTimeout(timer);
        stop();
        resolve(snap.data());
      }
    }, err => { clearTimeout(timer); reject(err); });
  });
}

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run inside the Firestore emulator.');
const env = await initializeTestEnvironment({ projectId: 'demo-void-qa' });
try {
  const owner = env.authenticatedContext('owner').firestore();
  const laptop = env.authenticatedContext('owner').firestore();
  const editor = env.authenticatedContext('editor').firestore();
  const visitor = env.authenticatedContext('visitor').firestore();
  const anon = env.unauthenticatedContext().firestore();
  await checkRoomQueue(env, owner, editor, visitor, anon);
  const page = db => doc(db,'users/owner/listeningHistory/a');
  const payload = {day: 20300,plays:{a:'event'}};
  await assertSucceeds(setDoc(page(owner),payload));
  await assertSucceeds(getDoc(page(laptop)));
  await assertSucceeds(getDocs(query(collection(laptop,'users/owner/listeningHistory'),where('day','>=',0))));
  for (const outsider of [editor,anon]) {
    await assertFails(getDoc(page(outsider)));
    await assertFails(getDocs(collection(outsider,'users/owner/listeningHistory')));
    await assertFails(setDoc(page(outsider),payload));
    await assertFails(deleteDoc(page(outsider)));
  }
  await assertFails(setDoc(page(owner),{...payload,plays:[]}));
  await assertFails(setDoc(page(owner),{...payload,plays:Object.fromEntries(Array.from({length:65},(_,i)=>['k'+i,'a']))}));
  await assertSucceeds(deleteDoc(page(laptop)));
  console.log('PASS – private listening history access, query and page limits');
  const group = db => doc(db, 'groups', 'testgroup');
  const song = { id: 'sample', name: 'Test song' };
  const changes = { members: arrayUnion('editor') };
  const create = { ownerUid: 'owner', members: ['owner'], songs: [], name: 'Room', joinOpen: false };
  await assertFails(setDoc(group(visitor), create));
  await assertSucceeds(setDoc(group(owner), create));
  await assertFails(getDoc(group(editor)));
  await assertFails(updateDoc(group(editor), changes));
  await assertSucceeds(updateDoc(group(owner), { joinOpen: true }));
  await assertFails(getDoc(group(anon)));
  await assertSucceeds(getDoc(group(editor)));
  await assertFails(getDocs(collection(visitor, 'groups')));
  await assertFails(updateDoc(group(visitor), { songs: [song] }));
  await assertFails(updateDoc(group(visitor), changes));
  await assertFails(updateDoc(group(editor), { ...changes, songs: [song] }));
  await assertSucceeds(updateDoc(group(editor), changes));
  await assertSucceeds(getDocs(query(collection(editor, 'groups'), where('members', 'array-contains', 'editor'))));
  const changed = observe(group(owner), data => data?.songs?.length === 1);
  await assertSucceeds(updateDoc(group(editor), { songs: arrayUnion(song) }));
  assert.equal((await changed).songs[0].id, 'sample');
  await assertFails(updateDoc(group(editor), { songs: Array(201).fill(song) }));
  assert.deepEqual((await getDoc(group(owner))).data().songs, [song]);
  const profile={description:'Favorite songs',cover:'data:image/jpeg;base64,AA==',color:'#b3b3ee'};
  await assertFails(updateDoc(group(editor),profile));
  await assertFails(updateDoc(group(owner),{cover:'https://invalid.test/image'}));
  await assertFails(updateDoc(group(owner),{color:'url(x)'}));
  await assertFails(updateDoc(group(owner),{description:'a'.repeat(301)}));
  await assertSucceeds(updateDoc(group(owner),profile));
  await assertFails(updateDoc(group(editor), { ownerUid: 'editor' }));
  await assertFails(updateDoc(group(editor), { members: ['editor'] }));
  await assertFails(updateDoc(group(editor), { joinOpen: false }));
  await assertFails(deleteDoc(group(editor)));
  await assertSucceeds(updateDoc(group(editor), { members: arrayRemove('editor') }));
  await assertSucceeds(updateDoc(group(editor), changes));
  await assertSucceeds(updateDoc(group(owner), { joinOpen: false }));
  await assertFails(getDoc(group(visitor)));
  await assertSucceeds(getDoc(group(editor)));
  await assertSucceeds(updateDoc(group(owner), { members: ['owner'] }));
  await assertFails(updateDoc(group(editor), { songs: [] }));
  await assertSucceeds(deleteDoc(group(owner)));

  const session = db => doc(db, 'users/owner/sessions/current');
  const state = { queue: [song], qIndex: 0, position: 41, isPlaying: true, repeatMode: 'all' };
  const data = sessionData(state, 'phone', 'Phone', serverTimestamp());
  const incoming = observe(session(laptop), doc => doc?.writer === 'phone');
  await assertSucceeds(runTransaction(owner, async tx => {
    await tx.get(session(owner));
    tx.set(session(owner), data);
  }));
  const resume = readSession(await incoming, 'laptop');
  assert.equal(resume.position, 41);
  assert.equal(resume.repeatMode, 'all');
  const moved = observe(session(owner), doc => doc?.writer === 'laptop');
  await assertSucceeds(setDoc(session(laptop), sessionData(state, 'laptop', 'Browser', serverTimestamp())));
  assert.equal(readSession(await moved, 'phone').song.id, 'sample');
  await assertFails(getDoc(session(editor)));
  await assertFails(setDoc(session(owner), { ...data, queue: Array(61).fill(song) }));
  await assertFails(setDoc(session(owner), { ...data, updatedAt: 9 }));
  await assertFails(setDoc(session(visitor), data));
  await assertFails(setDoc(session(owner), { ...data, qIndex: 1 }));
  await assertFails(deleteDoc(session(editor)));
  await assertSucceeds(deleteDoc(session(owner)));

  const year = db => doc(db, 'users/owner/years/2026');
  const play = client => runTransaction(client, async tx => {
    const ref = year(client);
    const before = await tx.get(ref);
    tx.set(ref, addYearPlay(before.data(), song, 40, new Date(2026, 2, 2)));
  });
  await Promise.all([assertSucceeds(play(owner)), assertSucceeds(play(laptop))]);
  const recap = (await getDoc(year(laptop))).data();
  assert.equal(recap.plays, 2);
  assert.equal(recap.months[2], 80);
  await assertFails(updateDoc(year(owner), { months: [80] }));
  await assertSucceeds(getDocs(collection(owner, 'users/owner/years')));
  await assertFails(getDoc(year(visitor)));
  await assertFails(updateDoc(year(editor), { plays: 99 }));
  await assertFails(getDoc(doc(visitor, 'users/owner/playlists/sample')));
  const part = db => doc(db, 'users/owner/playlists/sample/parts/first');
  await assertFails(setDoc(part(editor), {json: '[]'}));
  await assertFails(setDoc(part(owner), {json: '[]', extra: true}));
  await assertFails(setDoc(part(owner), {json: 1}));
  await assertSucceeds(setDoc(part(owner), {json: '[]'}));
  await assertFails(updateDoc(part(owner), {json: '[1]'}));
  await assertFails(getDoc(part(anon)));
  await assertFails(getDoc(part(visitor)));
  await assertFails(getDocs(collection(visitor, 'users/owner/playlists/sample/parts')));
  await assertSucceeds(getDoc(part(laptop)));
  await assertFails(deleteDoc(part(editor)));
  await assertSucceeds(deleteDoc(part(owner)));
  const deleted=db=>doc(db,'users/owner/playlists/recover');
  await assertSucceeds(setDoc(deleted(owner),{name:'Temporary',songs:[song]}));
  await assertFails(updateDoc(deleted(owner),{deletedAt:new Date(0)}));
  await assertSucceeds(updateDoc(deleted(owner),{deletedAt:serverTimestamp()}));
  await assertFails(updateDoc(deleted(owner),{songs:[]}));
  await assertFails(deleteDoc(deleted(owner)));
  await assertFails(updateDoc(deleted(visitor),{deletedAt:deleteField()}));
  await assertSucceeds(updateDoc(deleted(owner),{deletedAt:deleteField()}));
  await env.withSecurityRulesDisabled(async context=>{
    await updateDoc(deleted(context.firestore()),{deletedAt:new Date(Date.now()-31*86400_000)});
  });
  await assertFails(updateDoc(deleted(owner),{deletedAt:deleteField()}));
  await assertSucceeds(deleteDoc(deleted(owner)));
  await import('../test/social.emulator.js');
  await import('../test/playlist.emulator.js');
  const share = db => doc(db, 'shares/samplelink');
  await assertSucceeds(setDoc(share(owner), { ownerUid: 'owner', songs: [song] }));
  await assertSucceeds(getDoc(share(visitor)));
  await assertFails(getDocs(collection(editor, 'shares')));
  await assertFails(updateDoc(share(visitor), { songs: [] }));
  await assertSucceeds(deleteDoc(share(owner)));
  const room = db => doc(db, 'listeningRooms/abcdefghijklmnopqrst');
  const identity = { id: 'demo-1', source: 'saavn', name: 'Test' };
  const broadcast = { ...identity, ownerUid: 'owner', playing: false, position: 10, speed: 1, updatedAt: serverTimestamp() };
  await assertFails(setDoc(room(anon),broadcast));
  await assertFails(setDoc(room(editor),broadcast));
  await assertFails(setDoc(room(owner),{ ...broadcast, downloadUrl: 'unexpected' }));
  await assertFails(setDoc(room(owner),{ ...broadcast, source: 'other' }));
  await assertFails(setDoc(room(owner),{ ...broadcast, source: 'retired' }));
  await assertSucceeds(setDoc(room(owner),broadcast));
  await assertFails(getDoc(room(anon)));
  await assertFails(getDocs(collection(owner, 'listeningRooms')));
  await assertFails(updateDoc(room(editor),{playing:true,ownerUid:'editor',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(room(owner),{speed:100, updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(room(owner),{position:-1, updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(room(owner),{position:2, updatedAt:0}));
  const started=observe(room(editor), data=>data?.playing===true);
  await assertSucceeds(updateDoc(room(owner),{playing:true, position:15,updatedAt:serverTimestamp()}));
  assert.equal((await started).position,15);
  await assertFails(deleteDoc(room(editor)));
  const ended=observe(room(editor), data=>data===undefined);
  await assertSucceeds(deleteDoc(room(owner)));
  await ended;
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(room(context.firestore()), {...broadcast,updatedAt:new Date(Date.now()-180000)});
  });
  await assertFails(getDoc(room(editor)));
  await assertSucceeds(deleteDoc(room(owner)));

  const report = db=>doc(db,'songReports/example');
  const issue = {...identity,uid:'owner',reason:'Playback problem',note:'Stops early',createdAt:serverTimestamp()};
  await assertFails(setDoc(report(anon),issue));
  await assertFails(setDoc(report(editor),issue));
  await assertFails(setDoc(report(owner),{...issue,source:'retired'}));
  await assertFails(setDoc(report(owner),{...issue,note:'x'.repeat(501)}));
  await assertFails(setDoc(report(owner),{...issue,email:'unexpected'}));
  await assertSucceeds(setDoc(report(owner),issue));
  await assertFails(getDoc(report(owner)));
  await assertFails(getDoc(report(editor)));
  await assertFails(getDocs(collection(owner,'songReports')));
  await assertFails(setDoc(report(owner),issue));
  await assertFails(deleteDoc(report(owner)));
  console.log('PASS – host and guest permissions, expiry, room updates and private issue reports');
  console.log('PASS – membership, invitations, editor access, account sessions, recaps and private playlists');
} finally {
  await env.cleanup();
}
