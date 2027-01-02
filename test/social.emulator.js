import { editPlaylist } from '../src/library/playlistStorage.ts';
import { restoreVersion, versionIndex } from '../src/library/versions.ts';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocFromServer as getDoc,
  getDocs,
  getFirestore,
  setDoc,
  deleteDoc,
  updateDoc,
  setLogLevel,
} from 'firebase/firestore';
import {
  broadcast,
  clearBroadcast,
  follow,
  disableActivity,
  publishProfile,
  settingsRef,
  readActivity,
} from '../src/social/storage.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw Error('Use the local Firestore emulator.');
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const apps = [];
setLogLevel('error');
function account(uid) {
  const app = initializeApp({ projectId: 'demo-void-qa' }, 'private-social-' + (uid || 'anonymous'));
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
  return db;
}
const a = account('alice'),
  b = account('bob'),
  visitor = account('carol'),
  guest = account();
const song = { id: 'x', name: 'Sample', primaryArtists: 'Singer', downloadUrl: [{ url: 'fixture' }] };
const draft = {
  bio: 'Hello',
  handle: 'Alice',
  avatar: '',
  lists: [{ name: 'Daily', id: 'hidden', songs: [song] }],
  enabled: false,
};
const profile = (db) => doc(db, 'profiles', 'alice');
const profileId = async () => (await getDoc(profile(a))).data().revision;
const activity = (db) => doc(db, 'activity', 'alice');
const blocked = async (p) => assert.rejects(p, /permission/i);
try {
  await publishProfile(a, 'alice', '', draft);
  const first = await profileId();
  const snap = (await getDoc(profile(b))).data();
  assert.equal(snap.handle, 'alice');
  assert.equal(snap.lists[0].songs[0].source, 'saavn');
  assert.doesNotMatch(JSON.stringify(snap), /hidden|fixture|downloadUrl/);
  await blocked(getDoc(profile(guest)));
  await blocked(getDocs(collection(b, 'profiles')));
  await blocked(getDoc(settingsRef(b, 'alice')));
  await blocked(updateDoc(profile(b), { bio: 'spoof' }));
  await blocked(updateDoc(profile(a), { email: 'private' }));
  await blocked(deleteDoc(doc(a, 'handles', 'alice')));
  await blocked(setDoc(doc(b, 'handles', 'orphan'), { uid: 'bob' }));
  await assert.rejects(publishProfile(b, 'bob', '', draft), /taken/);
  await publishProfile(b, 'bob', '', { ...draft, handle: 'bob' });
  await blocked(broadcast(a, 'alice', 'one', song));
  await publishProfile(a, 'alice', first, { ...draft, handle: 'ally', enabled: true });
  assert.equal((await getDoc(doc(b, 'handles', 'alice'))).exists(), false);
  assert.equal((await getDoc(doc(b, 'handles', 'ally'))).data().uid, 'alice');
  await assert.rejects(publishProfile(a, 'alice', first, null), /changed/);
  console.log('PASS – username claims, rename, private settings, public snapshots and stale profile edits');
  await broadcast(a, 'alice', 'one', song);
  await follow(b, 'bob', 'alice', true);
  await blocked(getDoc(activity(b)));
  await follow(a, 'alice', 'bob', true);
  assert.equal(readActivity((await getDoc(activity(b))).data(), Date.now()).song.id, 'x');
  await blocked(getDoc(activity(visitor)));
  await blocked(getDocs(collection(b, 'users', 'alice', 'following')));
  await blocked(broadcast(b, 'alice', 'spoof', song));
  await broadcast(a, 'alice', 'two', song);
  await clearBroadcast(a, 'alice', 'one');
  assert.equal((await getDoc(activity(a))).data().writer, 'two');
  await follow(a, 'alice', 'bob', false);
  await blocked(getDoc(activity(b)));
  const prior = await profileId();
  await disableActivity(a, 'alice');
  assert.equal((await getDoc(profile(a))).data().lists.length, 1);
  await assert.rejects(publishProfile(a, 'alice', prior, { ...draft, enabled: true }), /changed/);
  await publishProfile(a, 'alice', await profileId(), { ...draft, handle: 'ally' });
  assert.equal((await getDoc(activity(a))).exists(), false);
  await blocked(broadcast(a, 'alice', 'one', song));
  await publishProfile(a, 'alice', await profileId(), null);
  assert.equal((await getDoc(profile(b))).exists(), false);
  assert.equal((await getDoc(doc(b, 'handles', 'ally'))).exists(), false);
  console.log('PASS – live listening opt-in, mutual follows, unfollow, multi-device cleanup and unpublish');
  const group = (db) => doc(db, 'groups', 'friends-versions');
  await setDoc(group(a), { name: 'Social', ownerUid: 'alice', members: ['alice'], joinOpen: true, songs: [song] });
  await updateDoc(group(b), { members: ['alice', 'bob'] });
  assert.equal(await editPlaylist(group(b), { songs: [song] }, new Map([[0, null]])), true);
  const log = await versionIndex(group(a));
  await blocked(getDoc(doc(group(b), 'versions', log.ids[0])));
  await blocked(getDoc(doc(group(visitor), 'versions', log.ids[0])));
  await blocked(updateDoc(group(b), { revisions: [] }));
  await blocked(restoreVersion(group(b), log.ids[0], log.basis));
  await updateDoc(group(a), { members: ['alice'], joinOpen: false });
  assert.equal(await restoreVersion(group(a), log.ids[0], log.basis), true);
  const restored = (await getDoc(group(a))).data();
  assert.deepEqual(restored.members, ['alice']);
  assert.equal(restored.joinOpen, false);
  assert.equal(restored.songs.length, 1);
  console.log('PASS – collaborative edits preserve owner-only version access and current membership');
  const note = (db) => doc(db, 'users/alice/playlistNotes/list/entries/one');
  await setDoc(note(a), { note: 'private' });
  await blocked(getDoc(note(b)));
  await blocked(setDoc(note(b), { note: 'changed' }));
  await blocked(setDoc(note(a), { note: 'x'.repeat(501) }));
  await deleteDoc(note(a));
  console.log('PASS – private per-track note permissions and size limit');
} finally {
  await Promise.all(apps.map((app) => deleteApp(app)));
}
