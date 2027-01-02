import { readAlbums, type SavedAlbum } from '../library/albums';
import { deletion, canRecover, expirePlaylist, type DeletedPlaylist } from '../library/recovery';
import { useDeviceLibrary } from '../offline/useDeviceLibrary';
import { useOnline } from '../platform/pwa';
import { personalReader } from '../library/playlistStorage';
import type { User } from 'firebase/auth';
import { trackList, type Track, type Playlist, type Artist } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { useEffect, useState, useMemo } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { useListeningHistory } from './useListeningHistory';

// This hook lives inside the player keyed by uid, including its pending writes and listeners.
export default function useAccountLibrary(user: Pick<User, 'uid' | 'email'>) {
  const { uid, email } = user;
  const online = useOnline();
  const [profileReady, setProfileReady] = useState(false);
  const [listsReady, setListsReady] = useState(false);
  const [trash, setTrash] = useState<DeletedPlaylist[]>([]);
  const [now, setNow] = useState(Date.now);
  const deleted = useMemo(() => trash.filter((item) => canRecover(item.deletedAt, now)), [trash, now]);
  useEffect(() => {
    if (!online || !trash.length) return;
    for (const item of trash) {
      if (item.deletedAt && !canRecover(item.deletedAt, now))
        void expirePlaylist(doc(db, 'users', uid, 'playlists', item.id), item.deletedAt).catch(() => {});
    }
    const timer = setTimeout(() => setNow(Date.now()), 60_000);
    return () => clearTimeout(timer);
  }, [uid, trash, online, now]);
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [followed, setFollowed] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<SavedAlbum[]>([]);
  const live = useMemo(
    () => ({ liked: likedSongs, playlists: userPlaylists, followed, albums }),
    [likedSongs, userPlaylists, followed, albums],
  );
  const device = useDeviceLibrary(uid, online, live, profileReady, listsReady);
  const [stats, setStats] = useState<Stats | null>(null);
  const [legacy, setLegacy] = useState<Track[]>([]);
  const listening = useListeningHistory(uid, online, legacy);
  useEffect(() => {
    if (!online) return;
    let active = true;
    const profile = doc(db, 'users', uid);
    const playlists = personalReader();
    let version = 0;
    const unsubscribe = onSnapshot(
      collection(db, 'users', uid, 'playlists'),
      { includeMetadataChanges: true },
      async (snapshot) => {
        if (snapshot.metadata.fromCache) return;
        const token = ++version;
        const removed: DeletedPlaylist[] = [];
        const docs = snapshot.docs.filter((d) => {
          const entry = deletion(d);
          if (entry) removed.push(entry);
          return !entry;
        });
        setTrash(removed.sort((a, b) => b.deletedAt - a.deletedAt));
        setNow(Date.now());
        playlists.prune(new Set(docs.map((d) => d.id)));
        const loaded = await Promise.all(docs.map((d) => playlists.read(d).catch(() => null)));
        if (!active || token !== version) return;
        if (loaded.includes(null)) {
          toast.error('A playlist couldn’t be loaded. Check your connection and refresh.');
          setUserPlaylists((previous) =>
            loaded.flatMap((list, index) => list ?? previous.find((item) => item.id === docs[index].id) ?? []),
          );
          setListsReady(false);
          return;
        }
        setUserPlaylists(loaded.filter((list) => list !== null));
        setListsReady(true);
      },
      () => {
        if (active) toast.error('Couldn’t load your playlists.');
      },
    );

    let lastLibrary = '',
      lastHistory = '';
    let initialized = false;
    const stopProfile = onSnapshot(
      profile,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!active || snapshot.metadata.fromCache) return;
        if (!snapshot.exists()) {
          void setDoc(profile, { email }, { merge: true }).catch(() => {
            if (active) toast.error('Couldn’t create your library.');
          });
          return;
        }
        const data = snapshot.data();
        const signature = JSON.stringify([data.likedSongs, data.followedArtists, data.savedAlbums]);
        if (lastLibrary !== signature) {
          lastLibrary = signature;
          setFollowed(trackList(data.followedArtists).map((a) => ({ ...a, id: String(a.id) })));
          setLikedSongs(trackList(data.likedSongs));
          setAlbums(readAlbums(data.savedAlbums));
          setProfileReady(true);
        }
        const old = JSON.stringify(data.history ?? []);
        if (old !== lastHistory) {
          lastHistory = old;
          setLegacy(trackList(data.history));
        }
        if (initialized) return;
        initialized = true;
        setStats(data.stats || null);
      },
      () => {
        if (active) toast.error('Couldn’t sync your library. Check your connection.');
      },
    );
    return () => {
      active = false;
      unsubscribe();
      stopProfile();
    };
  }, [uid, email, online]);

  return {
    device,
    deleted,
    albums: device.shown.albums ?? [],
    likedSongs: device.shown.liked,
    setLikedSongs,
    userPlaylists: device.shown.playlists,
    listening,
    history: listening.history,
    addToHistory: listening.addToHistory,
    followed: device.shown.followed,
    setFollowed,
    stats,
    setStats,
  };
}

export type Account = ReturnType<typeof useAccountLibrary>;
