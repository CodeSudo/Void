import { personalReader } from '../library/playlistStorage';
import type { User } from 'firebase/auth';
import { trackList, type Track, type Playlist, type Artist } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { useEffect, useRef, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { trimSong } from '../domain/userdata';
import { historyKey, mergeHistory, readList, validSong, writeSetting } from '../library/library';

// This hook lives inside the player keyed by uid, including its pending writes and listeners.
export default function useAccountLibrary(user: Pick<User, 'uid' | 'email'>) {
  const { uid, email } = user;
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<Playlist[]>([]);
  const [followed, setFollowed] = useState<Artist[]>([]);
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
    let active = true;
    const profile = doc(db, 'users', uid);
    const playlists = personalReader();
    let version = 0;
    const unsubscribe = onSnapshot(
      collection(db, 'users', uid, 'playlists'),
      async (snapshot) => {
        const token = ++version;
        playlists.prune(new Set(snapshot.docs.map((d) => d.id)));
        const loaded = await Promise.all(snapshot.docs.map((d) => playlists.read(d).catch(() => null)));
        if (!active || token !== version) return;
        if (loaded.includes(null))
          toast.error('A playlist couldn’t be loaded. Check your connection and refresh.');
        setUserPlaylists(loaded.filter((list) => list !== null));
      },
      () => {
        if (active) toast.error('Couldn’t load your playlists.');
      },
    );

    async function load() {
      const snapshot = await getDoc(profile);
      if (!active) return;
      if (!snapshot.exists()) await setDoc(profile, { email }, { merge: true });
      if (!active) return;
      const data = snapshot.data() || {};
      setFollowed(trackList(data.followedArtists).map((a) => ({ ...a, id: String(a.id) })));
      setStats(data.stats || null);
      setLikedSongs(trackList(data.likedSongs));
      const state = historyState.current;
      const pending = state.songs.length > 0;
      state.songs = mergeHistory(state.songs, data.history);
      state.loaded = true;
      setHistory(state.songs);
      if (pending) saveHistory(state.songs);
    }

    load().catch(() => {
      if (active) toast.error('Couldn’t sync your library. Check your connection.');
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, email]);

  return {
    likedSongs,
    setLikedSongs,
    userPlaylists,
    history,
    addToHistory,
    followed,
    setFollowed,
    stats,
    setStats,
  };
}

export type Account = ReturnType<typeof useAccountLibrary>;
