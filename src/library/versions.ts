import {
  deleteField,
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';

export const MAX_VERSIONS = 10;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
export const versionIds = (raw: DocumentData): string[] =>
  Array.isArray(raw.revisions) ? raw.revisions.filter(validId).slice(0, MAX_VERSIONS) : [];
const partIds = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter(validId) : []);
export function storedParts(raw: DocumentData) {
  return [...new Set([...partIds(raw.parts), ...versionIds(raw).flatMap((id) => partIds(raw.retained?.[id]))])];
}
export function discardVersions(tx: Transaction, ref: DocumentReference, raw: DocumentData) {
  for (const id of versionIds(raw)) tx.delete(doc(ref, 'versions', id));
}

// Snapshot only editable fields. Invite state, collaborators, links, private notes
// and deletion markers must never be copied or restored by a version.
function fields(raw: DocumentData) {
  return {
    name: raw.name,
    description: raw.description ?? '',
    color: raw.color ?? '',
    cover: raw.cover ?? '',
    ...(Array.isArray(raw.parts) ? { parts: raw.parts } : { songs: raw.songs ?? [] }),
  };
}
export function commitEdit(
  tx: Transaction,
  ref: DocumentReference,
  raw: DocumentData,
  patch: DocumentData,
  reason: string,
) {
  const key = crypto.randomUUID();
  const before = versionIds(raw);
  const revisions = [key, ...before].slice(0, MAX_VERSIONS);
  tx.set(doc(ref, 'versions', key), { ...fields(raw), reason, at: serverTimestamp() });
  const retired = before[MAX_VERSIONS - 1];
  if (retired) tx.delete(doc(ref, 'versions', retired));
  const changes: DocumentData = { ...patch, revisions };
  // Reuse immutable parts across versions of large personal playlists. A
  // retired chunk is deleted only after its last retained reference disappears.
  if (Array.isArray(raw.parts) || raw.retained) {
    const retained: Record<string, string[]> = {};
    for (const id of revisions) {
      const ids = partIds(id === key ? raw.parts : raw.retained?.[id]);
      if (ids.length) retained[id] = ids;
    }
    const keep = new Set([
      ...Object.values(retained).flat(),
      ...partIds('parts' in patch ? patch.parts : raw.parts),
    ]);
    if (retired)
      for (const id of partIds(raw.retained?.[retired])) if (!keep.has(id)) tx.delete(doc(ref, 'parts', id));
    changes.retained = retained;
  }
  tx.update(ref, changes);
}

const fingerprint = (raw: DocumentData) => JSON.stringify([versionIds(raw)[0], fields(raw)]);
export async function versionIndex(ref: DocumentReference) {
  const raw = (await getDocFromServer(ref)).data();
  if (!raw || 'deletedAt' in raw) throw Error('Playlist unavailable');
  return { ids: versionIds(raw), basis: fingerprint(raw) };
}

export async function restoreVersion(ref: DocumentReference, key: string, basis: string) {
  if (!validId(key)) return false;
  return runTransaction(ref.firestore, async (tx) => {
    const raw = (await tx.get(ref)).data();
    if (!raw || 'deletedAt' in raw || !versionIds(raw).includes(key) || fingerprint(raw) !== basis) return false;
    const saved = (await tx.get(doc(ref, 'versions', key))).data();
    if (!saved || (!Array.isArray(saved.parts) && !Array.isArray(saved.songs))) return false;
    const patch: DocumentData = fields(saved);
    if (saved.parts) patch.songs = deleteField();
    else if (raw.parts) patch.parts = deleteField();
    commitEdit(tx, ref, raw, patch, 'Before restoring a version');
    return true;
  });
}
