import type { Listen } from '../library/playHistory';
import { readAlbums } from '../library/albums';
import { profileFields } from '../library/playlistProfile';
import type { Change, LibraryCopy, Pending } from './changes';
import { trackList, isRecord } from '../domain/music';

export type FileInfo = { id: string; name: string; size: number; modified: number; added: number };
let connection: Promise<IDBDatabase> | undefined;

export function deviceDB() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('void-device', 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        for (const store of ['library', 'files', 'audio']) db.createObjectStore(store);
        db.createObjectStore('pending', { autoIncrement: true, keyPath: 'key' }).createIndex('uid', 'uid');
      };
      open.onsuccess = () => {
        const db = open.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
      open.onerror = () => reject(open.error);
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  return connection;
}

async function transaction<T>(names: string[], write: boolean, run: (tx: IDBTransaction) => IDBRequest<T>) {
  const db = await deviceDB();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(names, write ? 'readwrite' : 'readonly');
    tx.onabort = () => reject(tx.error ?? Error('Storage unavailable'));
    try {
      const request = run(tx);
      tx.oncomplete = () => resolve(request.result);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

const range = (uid: string) => IDBKeyRange.bound([uid, ''], [uid, '\uffff']);
export const listFiles = (uid: string): Promise<FileInfo[]> =>
  transaction(['files'], false, (tx) => tx.objectStore('files').getAll(range(uid)));
export const readAudio = (uid: string, id: string): Promise<Blob | undefined> =>
  transaction(['audio'], false, (tx) => tx.objectStore('audio').get([uid, id]));

export const removeAudio = (uid: string, id?: string) =>
  transaction(['files', 'audio'], true, (tx) => {
    const key = id ? [uid, id] : range(uid);
    tx.objectStore('files').delete(key);
    return tx.objectStore('audio').delete(key);
  });

// The input is a file chosen on this device, never a catalog URL.
export function saveAudio(uid: string, file: File) {
  if (
    !file.size ||
    (!file.type.startsWith('audio/') && !(!file.type && /\.(mp3|wav|flac|m4a|ogg|opus|aac)$/i.test(file.name)))
  )
    throw Error('Choose a non-empty audio file.');
  const info: FileInfo = {
    id: JSON.stringify([file.name, file.size, file.lastModified]),
    name: file.name,
    size: file.size,
    modified: file.lastModified,
    added: Date.now(),
  };
  return transaction(['files', 'audio'], true, (tx) => {
    const key = [uid, info.id];
    tx.objectStore('files').put(info, key);
    return tx.objectStore('audio').put(file.slice(0, file.size, file.type), key);
  });
}

export const pendingChanges = (uid: string): Promise<Pending[]> =>
  transaction(['pending'], false, (tx) => tx.objectStore('pending').index('uid').getAll(uid));

export const enqueueChange = (uid: string, change: Change) =>
  transaction(['pending'], true, (tx) => tx.objectStore('pending').add({ uid, change }));

export const acknowledge = (key: number) =>
  transaction(['pending'], true, (tx) => tx.objectStore('pending').delete(key));

// A separate compound key keeps unsynced history independent of library downloads.
export const holdPlay = (uid: string, entry: Listen) =>
  transaction(['library'], true, (tx) => tx.objectStore('library').put(entry, [uid, 'play', entry.id]));
export const forgetHeldPlay = (uid: string, id: string) =>
  transaction(['library'], true, (tx) => tx.objectStore('library').delete([uid, 'play', id]));
export const heldPlays = (uid: string): Promise<Listen[]> =>
  transaction(['library'], false, (tx) =>
    tx.objectStore('library').getAll(IDBKeyRange.bound([uid, 'play', ''], [uid, 'play', '\uffff'])),
  );

export const saveCopy = (uid: string, copy: LibraryCopy) =>
  transaction(['library'], true, (tx) => tx.objectStore('library').put({ ...copy, updated: Date.now() }, uid));
export const clearCopy = (uid: string) =>
  transaction(['library'], true, (tx) => tx.objectStore('library').delete(uid));

export async function readCopy(uid: string) {
  const data: unknown = await transaction(['library'], false, (tx) => tx.objectStore('library').get(uid));
  if (!isRecord(data) || !Array.isArray(data.playlists)) return null;
  return {
    updated: Number(data.updated) || 0,
    liked: trackList(data.liked),
    albums: readAlbums(data.albums),
    followed: trackList(data.followed).map((a) => ({ ...a, id: String(a.id) })),
    playlists: data.playlists.flatMap((p) =>
      isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string'
        ? [
            {
              id: p.id,
              name: p.name,
              ...profileFields({ ...p, cover: p.image }),
              songs: trackList(p.songs),
              shareId: typeof p.shareId === 'string' ? p.shareId : undefined,
              parts:
                Array.isArray(p.parts) &&
                p.parts.every((part) => typeof part?.id === 'string' && Number.isInteger(part?.count))
                  ? p.parts
                  : undefined,
            },
          ]
        : [],
    ),
  };
}
