import {
  collection,
  deleteField,
  doc,
  documentId,
  getDocs,
  query,
  runTransaction,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore';
import { commitEdit, discardVersions, storedParts } from './versions';
import { markCopies, identifyReplacements } from './noteKeys';
import { editedTracks, type TrackEdits } from './playlistTools';
import { profileFields, playlistProfile, type PlaylistProfile } from './playlistProfile';
import { isTrack, trackList, type Playlist, type Track } from '../domain/music';
import { sameTrack, trackKey } from '../domain/tracks';
import { trimSong } from '../domain/userdata';

const PART_BYTES = 400 * 1024;
const PART_TRACKS = 200;
const BATCH = 8;
const encoder = new TextEncoder();

// An opaque string avoids indexing thousands of nested metadata fields. Count encoded
// bytes, including JSON escaping, so multilingual albums and long URLs fit too.
export function packTracks(songs: Track[]) {
  const parts: string[] = [];
  let bytes = 2;
  let rows: string[] = [];
  for (const song of songs) {
    const row = JSON.stringify(song);
    const size = encoder.encode(row).length;
    if (size + 2 > PART_BYTES) throw Error('Track metadata is too large');
    if (rows.length === PART_TRACKS || bytes + size + 1 > PART_BYTES) {
      parts.push('[' + rows.join(',') + ']');
      rows = [];
      bytes = 2;
    }
    rows.push(row);
    bytes += size + 1;
  }
  if (rows.length) parts.push('[' + rows.join(',') + ']');
  return parts;
}

// Part IDs are immutable. Reuse unchanged data across library snapshots, but never
// cache another user's playlists or show a playlist with missing segments.
export function personalReader() {
  const cache = new Map<string, Map<string, Track[]>>();
  async function read(snapshot: DocumentSnapshot, parent: DocumentReference = snapshot.ref): Promise<Playlist> {
    const data = snapshot.data();
    if (!data || 'deletedAt' in data) throw Error('Playlist missing');
    const playlist: Playlist = {
      id: snapshot.id,
      ...profileFields(data),
      name: String(data.name || 'Untitled'),
      shareId: typeof data.shareId === 'string' ? data.shareId : undefined,
      songs: trackList(data.songs),
    };
    if (!Array.isArray(data.parts)) return playlist;
    const ids: string[] = data.parts;
    const parts = cache.get(snapshot.id) ?? new Map<string, Track[]>();
    cache.set(snapshot.id, parts);
    const active = new Set(ids);
    for (const id of parts.keys()) if (!active.has(id)) parts.delete(id);
    const missing = ids.filter((id) => !parts.has(id));
    for (let i = 0; i < missing.length; i += 10) {
      const docs = await getDocs(
        query(collection(parent, 'parts'), where(documentId(), 'in', missing.slice(i, i + 10))),
      );
      for (const part of docs.docs) {
        const rows: unknown = JSON.parse(part.data().json);
        if (!Array.isArray(rows) || !rows.every(isTrack)) throw Error('Invalid playlist part');
        parts.set(part.id, rows);
      }
    }
    playlist.parts = ids.map((id) => {
      const rows = parts.get(id);
      if (!rows) throw Error('Missing playlist part');
      return { id, count: rows.length };
    });
    playlist.songs = ids.flatMap((id) => parts.get(id) ?? []);
    return playlist;
  }
  return {
    read,
    prune(ids: Set<string>) {
      for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id);
    },
  };
}

async function removeParts(ref: DocumentReference, ids: string[]) {
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = writeBatch(ref.firestore);
    for (const id of ids.slice(i, i + BATCH)) batch.delete(doc(ref, 'parts', id));
    await batch.commit();
  }
}

// Stage new immutable parts before publishing their ordered IDs in a single transaction.
// An interrupted write must never expose a partially imported playlist.
async function publish(
  ref: DocumentReference,
  parts: string[],
  apply: (tx: Transaction, snapshot: DocumentSnapshot, ids: string[]) => boolean,
  progress?: (percent: number) => void,
) {
  const ids: string[] = [];
  let published = false;
  try {
    for (let i = 0; i < parts.length; i += BATCH) {
      const batch = writeBatch(ref.firestore);
      for (const json of parts.slice(i, i + BATCH)) {
        const part = doc(collection(ref, 'parts'));
        ids.push(part.id);
        batch.set(part, { json });
      }
      await batch.commit();
      progress?.(Math.floor((95 * ids.length) / parts.length));
    }
    published = await runTransaction(ref.firestore, async (tx) => apply(tx, await tx.get(ref), ids));
    progress?.(100);
    return published;
  } finally {
    if (!published) await removeParts(ref, ids).catch(() => {});
  }
}

export async function savePersonal(
  ref: DocumentReference,
  name: string,
  tracks: Track[],
  progress?: (percent: number) => void,
) {
  const songs = markCopies(tracks.map(trimSong));
  const parts = packTracks(songs);
  await publish(
    ref,
    parts.length > 1 ? parts : [],
    (tx, current, ids) => {
      // Reopening a checkpoint after a successful save must not duplicate or overwrite it.
      if (current.exists()) return false;
      tx.set(ref, ids.length ? { name, parts: ids } : { name, songs });
      return true;
    },
    progress,
  );
}

function unchanged(current: DocumentSnapshot, list: Playlist) {
  const raw = current.data();
  if (!raw || 'deletedAt' in raw) return false;
  if (list.parts) return JSON.stringify(raw.parts) === JSON.stringify(list.parts.map((p) => p.id));
  return (
    !raw.parts &&
    Array.isArray(raw.songs) &&
    raw.songs.length === list.songs.length &&
    list.songs.every((song, i) => sameTrack(raw.songs[i], song))
  );
}

// Replace only the segment that changed. Validate against the live version to avoid
// dropping edits made on another device while the new data was being written.
async function replace(ref: DocumentReference, list: Playlist, index: number, songs: Track[]) {
  return publish(ref, packTracks(songs), (tx, current, ids) => {
    if (!unchanged(current, list)) return false;
    const parts = list.parts?.map((p) => p.id) ?? [];
    parts.splice(index, 1, ...ids);
    commitEdit(
      tx,
      ref,
      current.data()!,
      parts.length ? { parts, songs: deleteField() } : { parts: deleteField(), songs: [] },
      'Before changing songs',
    );
    return true;
  });
}

export async function appendPersonal(ref: DocumentReference, list: Playlist, items: Track[]) {
  const seen = new Set(list.songs.map(trackKey));
  const fresh = items
    .filter((song) => {
      const key = trackKey(song);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(trimSong);
  if (!fresh.length) return 0;
  const last = list.parts?.at(-1);
  const tail = last ? list.songs.slice(-last.count) : list.songs;
  const next = [...tail, ...fresh];
  const index = last ? (list.parts?.length ?? 1) - 1 : 0;
  if (!(await replace(ref, list, index, next))) throw Error('Playlist changed');
  return fresh.length;
}

export async function removePartSong(ref: DocumentReference, list: Playlist, song: Track, index: number) {
  if (!list.parts || !sameTrack(list.songs[index], song)) return false;
  return editPlaylist(ref, list, new Map([[index, null]]), 'Before removing a song');
}

export async function deletePersonal(ref: DocumentReference, deletedAt?: number) {
  const ids: string[] = await runTransaction(ref.firestore, async (tx) => {
    const list = (await tx.get(ref)).data();
    if (deletedAt !== undefined && list?.deletedAt?.toMillis?.() !== deletedAt) return [];
    if (list) discardVersions(tx, ref, list);
    tx.delete(ref);
    return list ? storedParts(list) : [];
  });
  await removeParts(ref, ids);
}

// Apply the reviewed changes together. Reuse immutable parts outside the edit
// and publish their replacements only if the original manifest still matches.
export async function editPlaylist(
  ref: DocumentReference,
  list: Playlist,
  edits: TrackEdits,
  reason = 'Before reviewing songs',
) {
  if (!edits.size || [...edits.keys()].some((i) => !Number.isInteger(i) || !list.songs[i])) return false;
  if (!list.parts) {
    return runTransaction(ref.firestore, async (tx) => {
      const current = await tx.get(ref);
      const data = current.data();
      if (!data || 'deletedAt' in data || data.parts || !Array.isArray(data.songs)) return false;
      const visible = trackList(data.songs);
      if (visible.length !== list.songs.length || !visible.every((song, i) => sameTrack(song, list.songs[i])))
        return false;
      const marked = markCopies(data.songs);
      const replacements = identifyReplacements(trackList(marked), edits);
      commitEdit(tx, ref, data, { songs: editedTracks(marked, replacements) }, reason);
      return true;
    });
  }
  const staged: string[] = [];
  const manifest: (number | string)[] = [];
  let offset = 0;
  const copies = markCopies(list.songs);
  const replacements = identifyReplacements(copies, edits);
  for (const part of list.parts) {
    const chunk = copies.slice(offset, offset + part.count);
    // A duplicate in a later legacy part can gain a copyId even when the
    // edit itself is in an earlier part. Publish both in the same manifest.
    if (chunk.some((copy, i) => edits.has(offset + i) || copy !== list.songs[offset + i])) {
      for (const json of packTracks(editedTracks(chunk, replacements, offset)))
        manifest.push(staged.push(json) - 1);
    } else manifest.push(part.id);
    offset += part.count;
  }
  if (offset !== list.songs.length) return false;
  return publish(ref, staged, (tx, current, ids) => {
    if (!unchanged(current, list)) return false;
    const parts = manifest.map((x) => (typeof x === 'string' ? x : ids[x]));
    commitEdit(tx, ref, current.data()!, parts.length ? { parts } : { parts: deleteField(), songs: [] }, reason);
    return true;
  });
}

export async function updateProfile(ref: DocumentReference, list: Playlist, next: PlaylistProfile) {
  return runTransaction(ref.firestore, async (tx) => {
    const raw = (await tx.get(ref)).data();
    if (!raw || 'deletedAt' in raw) return false;
    const before = playlistProfile(list);
    if (
      raw.name !== before.name ||
      (raw.description ?? '') !== before.description ||
      (raw.color ?? '') !== before.color ||
      (raw.cover ?? '') !== before.cover
    )
      return false;
    commitEdit(tx, ref, raw, { ...next }, 'Before editing playlist details');
    return true;
  });
}
