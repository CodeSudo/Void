// Local-only catalog and signed-in account fixture. No real credentials or remote requests.
export const auth = { currentUser: { uid: 'sample', getIdToken: async () => 'fixture-token' } },
  getFirestore = () => ({});
const noop = () => {};
export const doc = (root, ...path) => (typeof root === 'string' ? [root, ...path] : path).join('/'),
  collection = doc,
  query = (x, q) => (x.endsWith('listeningHistory') ? { path: x, ...q } : x),
  where = (field, op, value) => ({ field, op, value }),
  documentId = noop;
export const deleteDoc = async (ref) => {
    if (ref === roomPath) setTestRoom(null);
    else if (socialDoc(ref)) changeSocial(ref);
  },
  deleteField = () => 'delete-field',
  increment = noop,
  serverTimestamp = () => ({ toMillis: () => stamp, toDate: () => new Date(stamp) }),
  addDoc = async (ref, data) => {
    if (ref === 'listeningRooms') {
      setTestRoom(data);
      return { id: roomId };
    }
  },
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
const stats = {
  plays: 2,
  seconds: 120,
  since: 1,
  songs: { saavn_repeat: { n: 2, name: 'Daybreak', artist: 'Sample' } },
  artists: {},
};
const annual = {
  ...stats,
  year,
  months: [120, ...Array(11).fill(0)],
  details: { 0: { ...stats, days: { 1: 1, 2: 1 } } },
};
const stamp = Date.now();
const listeners = new Map();
export class FieldPath {
  constructor(...keys) {
    this.keys = keys;
  }
}
export const roomId = 'sampleRoom1234567890';
const roomPath = 'listeningRooms/' + roomId;
let room;
export const getTestRoom = () => room;
export function setTestRoom(data) {
  room = data;
  listeners.get(roomPath)?.(snapshot(roomPath));
}
function updateRoom(keys, value) {
  let next = { ...room };
  let target = next;
  for (const key of keys.slice(0, -1)) target = target[key] = { ...target[key] };
  const key = keys.at(-1);
  if (value === 'delete-field') delete target[key];
  else target[key] = value;
  setTestRoom(next);
}
const root = 'users/sample/playlists';
const extra = root + '/extra';
let sampleList;
function playlistDocs() {
  const docs = [{ id: 'playlist', data: () => ({ name: 'Device test', songs: [song] }) }];
  if (sampleList) docs.push({ id: 'extra', data: () => sampleList });
  return docs;
}
export function setSampleList(list) {
  sampleList = list;
  listeners.get(root)?.({ metadata: { fromCache: false }, docs: playlistDocs() });
}
const pick = { ...song, artist: 'Sample', language: 'Hindi' };
const testDocs = new Map([
  [
    'profiles/nova',
    {
      handle: 'nova',
      avatar: '',
      bio: 'Music for the last train home.',
      revision: 'sample',
      lists: [
        { name: 'After midnight', songs: [pick, { ...pick, id: 'night', name: 'Midnight' }] },
        { name: 'Sunday favorites', songs: [pick] },
      ],
    },
  ],
  ['handles/nova', { uid: 'nova' }],
  ['users/nova/following/sample', { since: 1 }],
  ['activity/nova', { song: pick, updatedAt: { toMillis: () => Date.now() } }],
]);
const socialDoc = (ref) =>
  /^(profiles|handles|activity)\//.test(ref) || /\/(versions|playlistNotes|social|following)\//.test(ref);
const following = 'users/sample/following';
function followedDocs() {
  return [...testDocs.keys()]
    .filter((k) => k.startsWith(following + '/'))
    .map((id) => ({ id: id.split('/').pop() }));
}
function changeSocial(ref, data) {
  if (data) testDocs.set(ref, data);
  else testDocs.delete(ref);
  listeners.get(ref)?.(snapshot(ref));
  if (ref.startsWith(following + '/'))
    listeners.get(following)?.({
      docs: followedDocs(),
    });
}
const snapshot = (ref) => ({
  id: ref.split('/').pop(),
  ref,
  exists: () => (socialDoc(ref) ? testDocs.has(ref) : true),
  metadata: { fromCache: false },
  data: () =>
    ref === roomPath ? room : ref === 'users/sample' ? profile : ref === extra ? sampleList : testDocs.get(ref),
});
export const getDoc = async (ref) => snapshot(ref),
  getDocFromServer = getDoc,
  getDocs = async () => ({ docs: [] });
const pages = new Map();
const pageObservers = new Set();
export const recordedPlays = () => [...pages.values()].reduce((n, p) => n + Object.keys(p.plays).length, 0);
export function saveTestPlays(id, entry) {
  const page = pages.get(id) ?? { day: entry.day, plays: {} };
  Object.assign(page.plays, entry.plays);
  for (const [key, value] of Object.entries(entry)) {
    if (key.startsWith('plays.') && value === 'delete-field') delete page.plays[key.slice(6)];
  }
  pages.set(id, page);
  for (const fn of pageObservers) fn(id);
}
export const onSnapshot = (ref, options, cb) => {
  const listener = typeof options === 'function' ? options : cb;
  if (ref.path?.endsWith('listeningHistory')) {
    const send = (changed) => {
      const changes = [...pages]
        .filter(
          ([id, v]) => (!changed || id === changed) && (ref.op === '<' ? v.day < ref.value : v.day >= ref.value),
        )
        .map(([id, value]) => ({ type: changed ? 'modified' : 'added', doc: { id, data: () => value } }));
      listener({ metadata: { fromCache: false }, docChanges: () => changes });
    };
    pageObservers.add(send);
    send();
    return () => pageObservers.delete(send);
  }
  listeners.set(ref, listener);
  if (ref === roomPath || ref === 'users/sample' || ref.endsWith('sessions/current') || socialDoc(ref))
    listener(snapshot(ref));
  else
    listener({
      metadata: { fromCache: false },
      docs:
        ref === following
          ? followedDocs()
          : ref.endsWith('playlists')
            ? playlistDocs()
            : ref.endsWith('years')
              ? [{ id: String(year), data: () => annual }]
              : [],
    });
  return () => listeners.delete(ref);
};
export const arrayRemove = () => [],
  arrayUnion = (...tracks) => tracks;
export const updateDoc = (ref, data, value) => {
  if (socialDoc(ref)) changeSocial(ref, { ...testDocs.get(ref), ...data });
  if (ref.includes('/listeningHistory/')) saveTestPlays(ref.split('/').pop(), data);
  if (ref === roomPath) {
    if (data instanceof FieldPath) updateRoom(data.keys, value);
    else if ('social.upcoming' in data) updateRoom(['social', 'upcoming'], data['social.upcoming']);
    else setTestRoom({ ...room, ...data });
  }
  if (ref === extra) {
    const next = { ...sampleList, ...data };
    for (const key of Object.keys(next)) if (next[key] === 'delete-field') delete next[key];
    setSampleList(next);
  }
  if (ref === 'users/sample') {
    Object.assign(profile, data);
    listeners.get(ref)?.(snapshot(ref));
    if (data.likedSongs?.length === 0) window.synced = true;
  }
  return Promise.resolve();
};
export const setDoc = updateDoc;
export const runTransaction = async (_, callback) =>
  callback({ get: getDoc, update: updateDoc, set: setDoc, delete: deleteDoc });
