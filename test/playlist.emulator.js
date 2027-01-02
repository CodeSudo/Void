import { restoreVersion, versionIndex, storedParts } from '../src/library/versions.ts';
import { noteKeys } from '../src/library/noteKeys.ts';
import { historyWriter, pagePlays } from '../src/library/playHistory.ts';
import { storePlay, removePlay } from '../src/account/historyStorage.ts';
import { albumRef } from '../src/library/albums.ts';
import { archivePlaylist, deletion, expirePlaylist, restorePlaylist } from '../src/library/recovery.ts';
import { addYearPlay } from '../src/library/listening.ts';
// Run from integration/firestore.mjs after loading the rules. Use the app's Firebase
// dependency here so the actual storage module and the test share the same SDK.
import assert from 'node:assert/strict';
import { replay, EditConflict } from '../src/offline/replay.ts';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
} from 'firebase/firestore';
import {
  appendPersonal,
  deletePersonal,
  editPlaylist,
  updateProfile,
  personalReader,
  removePartSong,
  savePersonal,
} from '../src/library/playlistStorage.ts';

const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const app = initializeApp({ projectId: 'demo-void-qa' }, 'playlist-storage');
const db = getFirestore(app);
connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: 'importer' } });
const playlists = collection(db, 'users/importer/playlists');
const ref = doc(playlists, 'large');
const parts = collection(ref, 'parts');
const reader = personalReader();
const read = async () => reader.read(await getDoc(ref));
const songs = Array.from({ length: 10000 }, (_, i) => ({
  id: String(i),
  name: 'Track ' + i,
  primaryArtists: 'Artist ' + i,
  ...(i % 2 ? { source: 'youtube' } : { source: 'saavn', downloadUrl: [{ url: 'fixture-' + i }] }),
}));

try {
  const user = doc(db, 'users/importer');
  const make = historyWriter(() => crypto.randomUUID());
  const play = make(songs[0], 1800000000000);
  const repeat = make(songs[0], play.at + 1);
  await Promise.all([storePlay(db, 'importer', play), storePlay(db, 'importer', repeat)]);
  await storePlay(db, 'importer', play);
  const page = doc(db, 'users/importer/listeningHistory/' + play.page);
  assert.equal(pagePlays(play.page, (await getDoc(page)).data()).length, 2);
  await removePlay(db, 'importer', play);
  assert.deepEqual(
    pagePlays(play.page, (await getDoc(page)).data()).map((x) => x.id),
    [repeat.id],
  );
  await setDoc(user, { history: [{ ...songs[1], playedAt: 400 }, songs[0]] }, { merge: true });
  await removePlay(db, 'importer', { ...play, page: '', at: 0 });
  assert.equal((await getDoc(user)).data().history.length, 1);
  console.log('PASS – concurrent play history, retries, legacy entries and per-play removal');
  const sync = (edit) => replay(db, 'importer', edit);
  const like = { kind: 'like', track: songs[1], liked: true };
  await sync(like);
  await sync(like);
  assert.equal((await getDoc(user)).data().likedSongs.length, 1);
  const album = { kind: 'album', album: albumRef({ ...songs[0], id: 'release' }), saved: true };
  await Promise.all([sync(album), sync({ ...album, album: { ...album.album, id: 'other' } })]);
  await sync({ ...album, album: { ...album.album, name: 'New spelling' } });
  const bookmarks = (await getDoc(user)).data();
  assert.equal(bookmarks.savedAlbums.length, 2);
  assert.equal(bookmarks.likedSongs.length, 1);
  assert.ok(bookmarks.savedAlbums.every((a) => !a.downloadUrl));
  await sync({ ...album, saved: false });
  await sync({ ...album, saved: false });
  assert.deepEqual(
    (await getDoc(user)).data().savedAlbums.map((a) => a.id),
    ['other'],
  );
  console.log('PASS – concurrent album bookmarks, retry and removal');
  await sync({ ...like, liked: false });
  assert.deepEqual((await getDoc(user)).data().likedSongs, []);
  await sync({ kind: 'create', id: ref.id, name: 'Offline', songs: songs.slice(0, 3) });
  await sync({ kind: 'add', id: ref.id, songs: [songs[3], songs[3]] });
  await assert.rejects(
    sync({ kind: 'remove', id: ref.id, index: 0, track: songs[1], occurrences: 1 }),
    EditConflict,
  );
  const removal = { kind: 'remove', id: ref.id, index: 1, track: songs[1], occurrences: 1 };
  await sync(removal);
  await sync(removal);
  assert.deepEqual(
    (await read()).songs.map((s) => s.id),
    ['0', '2', '3'],
  );
  await deletePersonal(ref);
  console.log('PASS – offline likes, playlist creation, appends, retries and conflicts');

  const recapRef = doc(db, 'users/importer/years/2027');
  let recap;
  for (let m = 0; m < 12; m++)
    for (let i = 0; i < 24; i++) recap = addYearPlay(recap, songs[m * 24 + i], 30, new Date(2027, m, 1 + i));
  await setDoc(recapRef, recap);
  const restored = (await getDoc(recapRef)).data();
  assert.equal(restored.details[11].plays, 24);
  assert.equal(restored.details[0].days[24], 1);
  assert.equal(restored.plays, 288);
  assert.equal(restored.details[0].otherSongs.youtube_23, 1);
  const promotedRecap = addYearPlay(restored, songs[23], 30, new Date(2027, 0, 25));
  await setDoc(recapRef, promotedRecap);
  const afterReplay = (await getDoc(recapRef)).data();
  assert.equal(afterReplay.details[0].songs.youtube_23.n, 2);
  assert.equal(afterReplay.details[0].artists.artist_23.n, 2);
  assert.equal(afterReplay.details[0].days[25], 1);
  console.log('PASS – monthly rankings and listening dates in the existing private year document');

  const progress = [];
  await savePersonal(ref, 'Full list', songs, (n) => progress.push(n));
  assert.ok(progress.length > 2);
  assert.equal(progress.at(-1), 100);
  assert.equal((await getDocs(playlists)).size, 1);
  const before = await read();
  assert.equal(before.parts.length, 50);
  assert.deepEqual(
    before.songs.map((s) => s.id),
    songs.map((s) => s.id),
  );
  assert.equal(before.songs[9999].source, 'youtube');
  await savePersonal(ref, 'Replayed save', songs.slice(0, 203));
  assert.equal((await read()).name, 'Full list');
  assert.equal((await getDocs(parts)).size, 50);
  assert.equal(await removePartSong(ref, before, songs[5000], 5000), true);
  assert.equal(await removePartSong(ref, before, songs[5], 5), false, 'stale edit is rejected');
  const updated = await read();
  assert.equal(updated.songs.length, 9999);
  assert.equal(updated.songs[5000].id, '5001');
  assert.equal(updated.parts[0].id, before.parts[0].id);
  assert.equal(await appendPersonal(ref, updated, [songs[0], songs[5000], songs[5000]]), 1);
  assert.equal((await read()).songs.at(-1).id, '5000');
  const edited = await read();
  const patch = new Map([
    [1, null],
    [9999, songs[3]],
  ]);
  assert.equal(await editPlaylist(ref, edited, patch), true);
  const result = await read();
  assert.equal(result.songs.length, 9999);
  assert.equal(result.songs[1].id, '2');
  assert.equal(result.songs.at(-1).id, '3');
  assert.equal(result.parts[1].id, edited.parts[1].id);
  assert.equal(await editPlaylist(ref, edited, patch), false);
  const kept = storedParts((await getDoc(ref)).data());
  assert.deepEqual((await getDocs(parts)).docs.map((p) => p.id).sort(), kept.sort());
  const prior = await versionIndex(ref);
  assert.equal(prior.ids.length, 3);
  const original = await reader.read(await getDoc(doc(ref, 'versions', prior.ids[2])), ref);
  assert.equal(original.songs.length, 10000);
  assert.equal(original.songs[5000].id, '5000');
  const profile = {
    name: 'Updated',
    description: 'A long commute',
    color: '#a0a0ee',
    cover: 'data:image/jpeg;base64,AA==',
  };
  assert.equal(await updateProfile(ref, result, profile), true);
  assert.equal(await updateProfile(ref, result, { ...profile, name: 'Stale' }), false);
  const styled = await read();
  assert.equal(styled.image, profile.cover);
  assert.equal(styled.description, profile.description);
  await archivePlaylist(ref, styled, 'importer');
  const gone = deletion(await getDoc(ref));
  assert.ok(gone.deletedAt);
  await assert.rejects(read(), /Playlist missing/);
  await assert.rejects(sync({ kind: 'add', id: ref.id, songs: [songs[1]] }), EditConflict);
  assert.equal(await editPlaylist(ref, styled, patch), false);
  assert.equal(await restorePlaylist(ref, gone.deletedAt - 1), false);
  assert.equal(await restorePlaylist(ref, gone.deletedAt), true);
  await expirePlaylist(ref, 1);
  const recovered = await read();
  assert.deepEqual(recovered.parts, styled.parts);
  assert.equal(recovered.songs.length, 9999);
  assert.equal(recovered.color, profile.color);
  assert.equal(
    await restoreVersion(ref, prior.ids[0], prior.basis),
    false,
    'a newer rename prevents a stale restore',
  );
  const latest = await versionIndex(ref);
  assert.equal(await restoreVersion(ref, prior.ids[2], latest.basis), true);
  assert.equal((await read()).songs.length, 10000);
  assert.equal((await read()).name, 'Full list');
  const undo = await versionIndex(ref);
  assert.equal(await restoreVersion(ref, undo.ids[0], undo.basis), true);
  assert.equal((await read()).name, profile.name);
  for (let i = 0; i < 10; i++)
    assert.equal(await updateProfile(ref, await read(), { ...profile, name: 'Rev ' + i }), true);
  assert.equal((await versionIndex(ref)).ids.length, 10);
  assert.equal((await getDoc(doc(ref, 'versions', prior.ids[2]))).exists(), false);
  assert.equal((await getDocs(parts)).size, recovered.parts.length);
  console.log('PASS – version preview, restore, undo, stale restore guard and retained part cleanup');
  console.log('PASS – large playlist review, stale edits, archive, offline conflict and restore');
  await deletePersonal(ref);
  assert.equal((await getDocs(parts)).size, 0);
  assert.equal((await getDocs(playlists)).size, 0);

  // Legacy chunks have no copy IDs. Removing the first copy must preserve
  // the later copy's private note, even when it lives in a different part.
  await setDoc(doc(parts, 'early'), { json: JSON.stringify([songs[0], songs[1]]) });
  await setDoc(doc(parts, 'middle'), { json: JSON.stringify([songs[7]]) });
  await setDoc(doc(parts, 'late'), { json: JSON.stringify([songs[0], songs[2]]) });
  await setDoc(ref, { name: 'Old copies', parts: ['early', 'middle', 'late'] });
  const legacyList = await read();
  const originalKeys = noteKeys(legacyList.songs);
  const notes = collection(db, 'users', 'importer', 'playlistNotes', 'personal:large', 'entries');
  await setDoc(doc(notes, originalKeys[0]), { note: 'First' });
  await setDoc(doc(notes, originalKeys[3]), { note: 'Second' });
  const survivingNote = async (index) => {
    const state = await read();
    assert.equal(state.parts[1].id, 'middle');
    const key = noteKeys(state.songs)[index];
    assert.equal(key, originalKeys[3]);
    assert.equal((await getDoc(doc(notes, key))).data().note, 'Second');
  };
  assert.equal(await removePartSong(ref, legacyList, songs[0], 0), true);
  await survivingNote(2);
  const log = await versionIndex(ref);
  assert.equal(await restoreVersion(ref, log.ids[0], log.basis), true);
  assert.deepEqual(noteKeys((await read()).songs), originalKeys);
  assert.equal(await editPlaylist(ref, await read(), new Map([[0, songs[4]]])), true);
  await survivingNote(3);
  await deletePersonal(ref);
  assert.equal((await getDocs(parts)).size, 0);
  console.log('PASS – duplicate notes survive deletes, restores and replacement across legacy parts');

  await savePersonal(ref, 'Small', songs.slice(0, 200));
  assert.equal((await read()).parts, undefined);
  assert.equal(await appendPersonal(ref, await read(), [songs[200]]), 1);
  const promoted = await read();
  assert.equal(promoted.songs.length, 201);
  assert.equal(promoted.parts.length, 2);
  assert.equal(await removePartSong(ref, promoted, songs[200], 200), true);
  assert.equal((await read()).parts.length, 1);
  await deletePersonal(ref);

  const group = doc(db, 'groups', 'recover-group');
  await setDoc(group, {
    ownerUid: 'importer',
    members: ['importer'],
    name: 'Together',
    songs: [songs[1]],
    joinOpen: true,
  });
  const groupList = { name: 'Together', id: 'group-recover-group', songs: [songs[1]] };
  assert.equal(await editPlaylist(group, groupList, new Map([[0, songs[2]]])), true);
  const backupIndex = await versionIndex(group);
  assert.equal(await restoreVersion(group, backupIndex.ids[0], backupIndex.basis), true);
  assert.equal((await getDoc(group)).data().songs[0].id, '1');
  assert.deepEqual((await getDoc(group)).data().members, ['importer']);
  await archivePlaylist(group, { groupId: group.id, id: 'group-' + group.id }, 'importer');
  await assert.rejects(getDoc(group), /permission/i);
  const [backup] = (await getDocs(playlists)).docs;
  assert.equal(backup.data().fromGroup, true);
  assert.equal(backup.data().members, undefined);
  assert.equal(backup.data().joinOpen, undefined);
  assert.equal(await restorePlaylist(backup.ref, deletion(backup).deletedAt), true);
  assert.equal((await reader.read(await getDoc(backup.ref))).songs.length, 1);
  await deletePersonal(backup.ref);

  const legacy = { id: 'old', name: 'Unsupported', source: 'retired' };
  await setDoc(ref, { name: 'Mixed library', songs: [legacy, songs[0], songs[0], songs[1]] });
  const mixed = await read();
  assert.equal(mixed.songs.length, 3);
  assert.equal(
    await editPlaylist(
      ref,
      mixed,
      new Map([
        [1, null],
        [2, songs[4]],
      ]),
    ),
    true,
  );
  assert.deepEqual((await getDoc(ref)).data().songs, [legacy, songs[0], songs[4]]);
  await deletePersonal(ref);

  // Force a rejected header after staging several batches. No broken list or orphaned data.
  await assert.rejects(savePersonal(ref, 'x'.repeat(1100000), songs.slice(0, 2000)));
  assert.equal((await getDoc(ref)).exists(), false);
  assert.equal((await getDocs(parts)).size, 0);
  await setDoc(ref, { name: 'Missing segment', parts: ['missing'] });
  await assert.rejects(read(), /Missing playlist part/);
  await deletePersonal(ref);
  console.log(
    'PASS – 10,000 mixed-source tracks in one playlist, reload, deduplication, edits, conflict detection and cleanup',
  );
} finally {
  await deleteApp(app);
}
