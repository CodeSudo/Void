import {
  collection,
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { isGroup, type Playlist } from '../domain/music';
import { discardVersions } from './versions';
import { deletePersonal } from './playlistStorage';

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export interface DeletedPlaylist {
  id: string;
  name: string;
  deletedAt: number;
  fromGroup: boolean;
}
export function deletion(snapshot: DocumentSnapshot): DeletedPlaylist | null {
  const raw = snapshot.data();
  if (!raw || !('deletedAt' in raw)) return null;
  const time = raw.deletedAt?.toMillis?.();
  return {
    id: snapshot.id,
    name: String(raw.name || 'Untitled'),
    deletedAt: Number.isFinite(time) ? time : 0,
    fromGroup: raw.fromGroup === true,
  };
}
export function canRecover(at: number, now = Date.now()) {
  return at > 0 && now < at + RETENTION_MS;
}

export async function archivePlaylist(ref: DocumentReference, list: Playlist, uid: string) {
  const group = isGroup(list);
  const backup = group ? doc(collection(ref.firestore, 'users', uid, 'playlists')) : null;
  await runTransaction(ref.firestore, async (tx) => {
    const live = (await tx.get(ref)).data();
    if (!live || 'deletedAt' in live) throw Error('Playlist unavailable');
    if (backup) {
      if (live.ownerUid !== uid) throw Error('Only the owner can delete a collaborative playlist');
      // A recovered copy must never re-enable invites or re-add past members.
      const { name, songs, cover = '', description = '', color = '' } = live;
      tx.set(backup, { name, songs, cover, description, color, deletedAt: serverTimestamp(), fromGroup: true });
      discardVersions(tx, ref, live);
      tx.delete(ref);
    } else tx.update(ref, { deletedAt: serverTimestamp() });
  });
}

export async function restorePlaylist(ref: DocumentReference, expected: number) {
  return runTransaction(ref.firestore, async (tx) => {
    const entry = deletion(await tx.get(ref));
    if (entry?.deletedAt !== expected || !canRecover(expected)) return false;
    tx.update(ref, { deletedAt: deleteField(), fromGroup: deleteField() });
    return true;
  });
}

// Only purge the deletion we actually observed. Another device may have
// restored the playlist (or deleted it a second time) since the snapshot.
export async function expirePlaylist(ref: DocumentReference, expected: number) {
  if (expected > 0 && !canRecover(expected)) await deletePersonal(ref, expected);
}
