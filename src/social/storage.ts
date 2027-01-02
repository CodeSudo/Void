import { doc, runTransaction, serverTimestamp, type Firestore, setDoc, deleteDoc } from 'firebase/firestore';
import { type Track, type Playlist, isGroup, isRecord } from '../domain/music';
import { validRef } from '../domain/invites';
import { handleOf, handlePattern, publication, publicPick, readProfile, MAX_LISTS, type Pick } from './taste';

export type SocialSettings = { enabled: boolean; lists: string[]; revision: string };
export const noSharing: SocialSettings = { enabled: false, lists: [], revision: '' };
export function socialSettings(raw: unknown): SocialSettings {
  if (!isRecord(raw) || !Array.isArray(raw.lists) || typeof raw.revision !== 'string') return noSharing;
  return {
    enabled: raw.enabled === true,
    lists: raw.lists.filter((id): id is string => typeof id === 'string').slice(0, MAX_LISTS),
    revision: raw.revision,
  };
}
export const settingsRef = (db: Firestore, uid: string) => doc(db, 'users', uid, 'social', 'settings');
export type Publication = { handle: string; bio: string; avatar: string; lists: Playlist[]; enabled: boolean };
export async function publishProfile(db: Firestore, uid: string, expected: string, draft: Publication | null) {
  const ref = doc(db, 'profiles', uid);
  const handle = handleOf(draft?.handle ?? '');
  if (draft && (!handlePattern.test(handle) || draft.lists.length > MAX_LISTS || draft.lists.some(isGroup)))
    throw Error('Check the username or selected playlists.');
  const revision = crypto.randomUUID();
  await runTransaction(db, async (tx) => {
    const old = readProfile(uid, (await tx.get(ref)).data());
    if ((old?.revision ?? '') !== expected) throw Error('Your profile changed. Reopen the editor to continue.');
    const next = draft ? doc(db, 'handles', handle) : null;
    if (next && old?.handle !== handle && (await tx.get(next)).exists())
      throw Error('That username is taken. Try another one.');
    if (old && old.handle !== handle) tx.delete(doc(db, 'handles', old.handle));
    if (!draft || !next) {
      tx.delete(ref);
      tx.delete(settingsRef(db, uid));
    } else {
      if (old?.handle !== handle) tx.set(next, { uid });
      tx.set(ref, {
        handle,
        revision,
        bio: draft.bio.trim().slice(0, 180),
        avatar: draft.avatar,
        lists: draft.lists.map((list) => publication(list.name, list.songs)),
      });
      tx.set(settingsRef(db, uid), { revision, lists: draft.lists.map((l) => l.id), enabled: draft.enabled });
    }
    if (!draft?.enabled) tx.delete(doc(db, 'activity', uid));
  });
}
// Revoke independently of playlist sync. Rotate the revision so a stale open
// editor on another device cannot accidentally switch sharing back on.
export async function disableActivity(db: Firestore, uid: string) {
  const settings = settingsRef(db, uid),
    profile = doc(db, 'profiles', uid);
  const revision = crypto.randomUUID();
  await runTransaction(db, async (tx) => {
    const current = socialSettings((await tx.get(settings)).data());
    if (!current.enabled) return;
    tx.update(profile, { revision });
    tx.set(settings, { ...current, revision, enabled: false });
    tx.delete(doc(db, 'activity', uid));
  });
}
export const followRef = (db: Firestore, uid: string, target: string) =>
  doc(db, 'users', uid, 'following', target);
export function follow(db: Firestore, uid: string, target: string, on: boolean) {
  if (target === uid) throw Error('Cannot follow yourself');
  const ref = followRef(db, uid, target);
  return on ? setDoc(ref, { since: serverTimestamp() }) : deleteDoc(ref);
}

export const ACTIVE_MS = 90_000;
export function readActivity(value: unknown, now: number): { song: Pick; until: number } | null {
  if (!isRecord(value) || !validRef(value.song)) return null;
  const stamp = value.updatedAt;
  if (!isRecord(stamp) || typeof stamp.toMillis !== 'function') return null;
  const at = stamp.toMillis();
  if (!Number.isFinite(at) || at > now + 10000 || now - at >= ACTIVE_MS) return null;
  const { name, id, source, artist, language } = value.song;
  return {
    song: {
      name,
      id,
      source,
      artist: typeof artist === 'string' ? artist : '',
      language: typeof language === 'string' ? language : '',
    },
    until: at + ACTIVE_MS,
  };
}
export function broadcast(db: Firestore, uid: string, writer: string, song: Track) {
  const pick = publicPick(song);
  if (!validRef(pick)) return Promise.reject(Error('Invalid recording'));
  return setDoc(doc(db, 'activity', uid), { writer, song: pick, updatedAt: serverTimestamp() });
}
export function clearBroadcast(db: Firestore, uid: string, writer: string) {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'activity', uid);
    if ((await tx.get(ref)).data()?.writer === writer) tx.delete(ref);
  });
}
