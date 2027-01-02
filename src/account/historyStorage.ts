import { type Firestore, doc, setDoc, updateDoc, deleteField, runTransaction } from 'firebase/firestore';
import { isTrack } from '../domain/music';
import { sameTrack } from '../domain/tracks';
import { historyPage, type Listen } from '../library/playHistory';

export function storePlay(db: Firestore, uid: string, entry: Listen) {
  return setDoc(doc(db, 'users', uid, 'listeningHistory', entry.page), historyPage(entry), { merge: true });
}

export async function removePlay(db: Firestore, uid: string, entry: Listen) {
  if (entry.page) {
    await updateDoc(doc(db, 'users', uid, 'listeningHistory', entry.page), {
      ['plays.' + entry.id]: deleteField(),
    });
    return;
  }
  // Older clients stored one occurrence per song on the profile. Compare both
  // the recording and its date so a later play on an older device survives.
  const ref = doc(db, 'users', uid);
  await runTransaction(db, async (tx) => {
    const list = (await tx.get(ref)).data()?.history;
    if (!Array.isArray(list)) return;
    const index = list.findIndex((s) => isTrack(s) && sameTrack(s, entry.song) && (s.playedAt || 0) === entry.at);
    if (index >= 0) tx.update(ref, { history: list.filter((_, i) => i !== index) });
  });
}
