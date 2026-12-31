import { isProvider, isTrack } from '../domain/music';
import { type ImportJob, type Match, SKIP } from './importJob';
import { MAX_IMPORT } from './spotifyPlaylist';

// One local draft per account. Only completed searches are written on each batch.
// A separate id key protects a replacement draft from stale tabs without reading the whole plan.
const range = (uid: string) => IDBKeyRange.bound([uid, -2], [uid, MAX_IMPORT]);
let opening: Promise<IDBDatabase> | undefined;

function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('void-spotify-imports', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

export async function loadDraft(uid: string): Promise<ImportJob | null> {
  const db = await database();
  const records = await new Promise<unknown[]>((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').getAll(range(uid));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (!records.length) return null;
  const [id, header, ...completed] = records;
  const plan = header as ImportJob['plan'];
  if (
    !plan ||
    id !== plan.id ||
    !/^[a-zA-Z0-9-]{12,80}$/.test(plan.id) ||
    (plan.provider !== 'auto' && !isProvider(plan.provider)) ||
    typeof plan.name !== 'string' ||
    !Number.isInteger(plan.attempt) ||
    !Array.isArray(plan.songs) ||
    !plan.songs.length ||
    !Array.isArray(plan.order) ||
    plan.order.length > MAX_IMPORT ||
    !plan.songs.every((s) => typeof s?.title === 'string' && typeof s?.artist === 'string') ||
    !plan.order.every((i) => Number.isInteger(i) && !!plan.songs[i])
  )
    throw Error('Invalid import draft');
  const rows: ImportJob['rows'] = Array(plan.songs.length).fill(undefined);
  for (const entry of completed) {
    const { index, row } = entry as { index: number; row: Match };
    if (
      plan.songs[index] &&
      Number.isInteger(index) &&
      Array.isArray(row?.choices) &&
      row.choices.every(isTrack) &&
      Number.isInteger(row.selected) &&
      row.selected >= SKIP &&
      row.selected < row.choices.length &&
      Number.isInteger(row.attempt)
    )
      rows[index] = row;
  }
  return { plan, rows };
}

type Change = 'start' | 'plan' | 'clear' | number[];

export async function writeDraft(uid: string, job: ImportJob, change: Change) {
  const db = await database();
  const { plan, rows } = job;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    const store = tx.objectStore('drafts');
    const current = store.get([uid, -2]);
    current.onsuccess = () => {
      if (change !== 'start' && current.result !== plan.id) {
        tx.abort();
        return;
      }
      if (change === 'clear' || change === 'start') store.delete(range(uid));
      if (change === 'start') store.put(plan.id, [uid, -2]);
      if (change === 'start' || change === 'plan') store.put(plan, [uid, -1]);
      if (Array.isArray(change)) for (const index of change) store.put({ index, row: rows[index] }, [uid, index]);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error('Import changed in another tab'));
  });
}
