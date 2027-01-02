import {
  doc,
  getDocFromServer,
  runTransaction,
  arrayRemove,
  arrayUnion,
  type Firestore,
} from 'firebase/firestore';
import { markCopies } from '../library/noteKeys';
import { commitEdit } from '../library/versions';
import { readAlbums, changeAlbum } from '../library/albums';
import { trackList } from '../domain/music';
import { sameTrack } from '../domain/tracks';
import { withoutOccurrence } from '../library/library';
import { appendPersonal, personalReader, removePartSong, savePersonal } from '../library/playlistStorage';
import { newTracks, removalState, type Change } from './changes';

export class EditConflict extends Error {}

// Replay operations against the latest account data rather than replacing a
// whole playlist with the potentially stale offline copy.
export async function replay(db: Firestore, uid: string, edit: Change) {
  if (edit.kind === 'album') {
    const ref = doc(db, 'users', uid);
    await runTransaction(db, async (tx) => {
      const before = readAlbums((await tx.get(ref)).data()?.savedAlbums);
      const savedAlbums = changeAlbum(before, edit.album, edit.saved);
      if (before.length !== savedAlbums.length) tx.set(ref, { savedAlbums }, { merge: true });
    });
    return;
  }
  if (edit.kind === 'like') {
    const ref = doc(db, 'users', uid);
    await runTransaction(db, async (tx) => {
      const current = await tx.get(ref);
      const previous = trackList(current.data()?.likedSongs).filter((song) => sameTrack(song, edit.track));
      if (edit.liked && !previous.length) tx.set(ref, { likedSongs: arrayUnion(edit.track) }, { merge: true });
      else if (!edit.liked && previous.length) tx.update(ref, { likedSongs: arrayRemove(...previous) });
    });
    return;
  }
  const ref = doc(db, 'users', uid, 'playlists', edit.id);
  if (edit.kind === 'create') return savePersonal(ref, edit.name, edit.songs);
  const snapshot = await getDocFromServer(ref);
  if (!snapshot.exists() || 'deletedAt' in snapshot.data())
    throw new EditConflict('This playlist was deleted on another device.');
  const current = await personalReader().read(snapshot);
  const conflict = () => new EditConflict('This playlist changed on another device. Review the pending edit.');
  if (edit.kind === 'add' && (current.parts || current.songs.length + edit.songs.length > 200)) {
    await appendPersonal(ref, current, edit.songs);
    return;
  }
  if (edit.kind === 'remove' && current.parts) {
    const status = removalState(current.songs, edit);
    if (status === 'already-removed') return;
    if (status === 'conflict') throw conflict();
    if (!(await removePartSong(ref, current, edit.track, edit.index)))
      throw Error('Playlist was edited. Retrying.');
    return;
  }
  await runTransaction(db, async (tx) => {
    const latest = (await tx.get(ref)).data();
    if (!Array.isArray(latest?.songs) || latest?.deletedAt) throw conflict();
    const visible = trackList(latest.songs);
    if (edit.kind === 'add') {
      const fresh = newTracks(visible, edit.songs);
      if (fresh.length)
        commitEdit(tx, ref, latest, { songs: [...latest.songs, ...fresh] }, 'Before adding songs offline');
    } else {
      const status = removalState(visible, edit);
      if (status === 'already-removed') return;
      const songs = withoutOccurrence(markCopies(latest.songs), edit.index, edit.track);
      if (!songs || status === 'conflict') throw conflict();
      commitEdit(tx, ref, latest, { songs }, 'Before removing a song offline');
    }
  });
}
