// Local-only catalog and signed-in account fixture. No real credentials or remote requests.
export const auth = { currentUser: { uid: 'sample' } },
  getFirestore = () => ({});
const noop = () => {};
export const doc = (_, ...path) => path.join('/'),
  collection = doc,
  query = (x) => x,
  where = noop,
  documentId = noop;
export const deleteDoc = noop,
  deleteField = noop,
  increment = noop,
  serverTimestamp = noop,
  addDoc = noop,
  writeBatch = noop;
export const signInWithEmailAndPassword = noop,
  createUserWithEmailAndPassword = noop,
  sendPasswordResetEmail = noop,
  signOut = noop;
export const onAuthStateChanged = (_, fn) => {
  fn({ uid: 'sample', email: 'sample@example.test' });
  return noop;
};
const song = { id: 'x', source: 'youtube', name: 'Test recording', primaryArtists: 'Sample' };
const profile = { likedSongs: [song], history: [song], followedArtists: [{ id: 'artist', name: 'Sample' }] };
const year = new Date().getFullYear();
const stats = { plays: 2, seconds: 120, since: 1, songs: {}, artists: {} };
const annual = {
  ...stats,
  year,
  months: [120, ...Array(11).fill(0)],
  details: { 0: { ...stats, days: { 1: 1, 2: 1 } } },
};
const listeners = new Map();
const snapshot = (ref) => ({
  exists: () => true,
  metadata: { fromCache: false },
  data: () => (ref === 'users/sample' ? profile : null),
});
export const getDoc = async (ref) => snapshot(ref),
  getDocFromServer = getDoc,
  getDocs = async () => ({ docs: [] });
export const onSnapshot = (ref, options, cb) => {
  const listener = typeof options === 'function' ? options : cb;
  listeners.set(ref, listener);
  if (ref === 'users/sample' || ref.endsWith('sessions/current')) listener(snapshot(ref));
  else
    listener({
      metadata: { fromCache: false },
      docs: ref.endsWith('playlists')
        ? [{ id: 'playlist', data: () => ({ name: 'Device test', songs: [song] }) }]
        : ref.endsWith('years')
          ? [{ id: String(year), data: () => annual }]
          : [],
    });
  return () => listeners.delete(ref);
};
export const arrayRemove = () => [],
  arrayUnion = (...tracks) => tracks;
export const updateDoc = (ref, data) => {
  if (ref === 'users/sample') {
    Object.assign(profile, data);
    listeners.get(ref)?.(snapshot(ref));
    if (data.likedSongs?.length === 0) window.synced = true;
  }
  return Promise.resolve();
};
export const setDoc = updateDoc;
export const runTransaction = async (_, callback) => callback({ get: getDoc, update: updateDoc, set: setDoc });
