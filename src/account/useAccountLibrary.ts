import { useDeviceLibrary } from '../offline/useDeviceLibrary';
import { useOnline } from '../platform/pwa';
import { personalReader } from '../library/playlistStorage';
import type { User } from 'firebase/auth';
import { trackList, type Track, type Playlist, type Artist } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { useEffect, useRef, useState, useMemo } from 'react';
import { collection, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { trimSong } from '../domain/userdata';
import { historyKey, mergeHistory, readList, validSong, writeSetting } from '../library/library';

// This hook lives inside the player keyed by uid, including its pending writes and listeners.
export default function useAccountLibrary(user: Pick<User, 'uid' | 'email'>) {
  const { uid, email } = user;
  const online = useOnline();
  const [profileReady, setProfileReady] = useState(false);
  const [listsReady, setListsReady] = useState(false);
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [followed, setFollowed] = useState<Artist[]>([]);
  const live = useMemo(
    () => ({ liked: likedSongs, playlists: userPlaylists, followed }),
    [likedSongs, userPlaylists, followed],
  );
  const device = useDeviceLibrary(uid, online, live, profileReady, listsReady);
  const [stats, setStats] = useState<Stats | null>(null);
  const [history, setHistory] = useState(() => readList(historyKey(uid), validSong).slice(0, 15));
  const historyState = useRef<{ loaded: boolean; songs: Track[] }>({ loaded: false, songs: [] });

  useEffect(() => {
    writeSetting(historyKey(uid), JSON.stringify(history));
  }, [uid, history]);

  function saveHistory(songs: Track[]) {
    updateDoc(doc(db, 'users', uid), { history: songs }).catch(() => {
      toast.error('Couldn’t sync your listening history.', { id: 'history-sync' });
    });
  }

  function addToHistory(song: Track) {
    const state = historyState.current;
    const track = { ...trimSong(song), playedAt: Date.now() };
    state.songs = mergeHistory([track], state.songs);
    setHistory((prev) => mergeHistory([track], prev));
    // Do not overwrite the remote list with a partial device cache during startup.
    if (state.loaded) saveHistory(state.songs);
  }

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
        playlists.prune(new Set(snapshot.docs.map((d) => d.id)));
        const loaded = await Promise.all(snapshot.docs.map((d) => playlists.read(d).catch(() => null)));
        if (!active || token !== version) return;
        if (loaded.includes(null)) {
          toast.error('A playlist couldn’t be loaded. Check your connection and refresh.');
          setUserPlaylists((previous) =>
            loaded.flatMap(
              (list, index) => list ?? previous.find((item) => item.id === snapshot.docs[index].id) ?? [],
            ),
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

    let lastLibrary = '';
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
        const signature = JSON.stringify([data.likedSongs, data.followedArtists]);
        if (lastLibrary !== signature) {
          lastLibrary = signature;
          setFollowed(trackList(data.followedArtists).map((a) => ({ ...a, id: String(a.id) })));
          setLikedSongs(trackList(data.likedSongs));
          setProfileReady(true);
        }
        if (initialized) return;
        initialized = true;
        setStats(data.stats || null);
        const state = historyState.current;
        const pending = !state.loaded && state.songs.length > 0;
        state.songs = mergeHistory(state.songs, data.history);
        state.loaded = true;
        setHistory(state.songs);
        if (pending) saveHistory(state.songs);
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
    likedSongs: device.shown.liked,
    setLikedSongs,
    userPlaylists: device.shown.playlists,
    history,
    addToHistory,
    followed: device.shown.followed,
    setFollowed,
    stats,
    setStats,
  };
}

export type Account = ReturnType<typeof useAccountLibrary>;
