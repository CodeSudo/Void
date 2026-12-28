import type { User } from 'firebase/auth';
import { isGroup, type Track, type Playlist } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { useMemo, useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import {
  doc,
  runTransaction,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  collection,
  addDoc,
} from 'firebase/firestore';
import { sameTrack } from '../domain/tracks';
import { withoutOccurrence } from './library';
import { trimSong } from '../domain/userdata';
import { useGroups, playlistRef } from './Groups';
import type { Account } from '../account/useAccountLibrary';

type LibraryTab = 'playlists' | 'liked' | 'recent' | 'artists' | 'recap' | 'stats';

export function useCollectionActions(
  user: Pick<User, 'uid'>,
  account: Account,
  active: React.RefObject<boolean>,
  onDeleted: () => void,
) {
  const { likedSongs, setLikedSongs, userPlaylists: personalLists } = account;
  const rooms = useGroups(user.uid);
  const userPlaylists = useMemo(() => [...rooms.groups, ...personalLists], [rooms.groups, personalLists]);
  const [importing, setImporting] = useState(false);

  const [playlistDraft, setPlaylistDraft] = useState<{
    songs: Track[];
    fromQueue: boolean;
    collaborative: boolean;
  } | null>(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null);
  const [songToAdd, setSongToAdd] = useState<Track | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const [libTab, setLibTab] = useState<LibraryTab>('playlists');
  const [libraryQuery, setLibraryQuery] = useState('');

  const isLiked = (song: Track) => likedSongs.some((s) => sameTrack(s, song));

  const pendingLikes = useRef(new Set<string>());
  const toggleLike = async (item: Track) => {
    const key = trackKey(item);
    if (pendingLikes.current.has(key)) return;
    pendingLikes.current.add(key);
    const previous = likedSongs.find((song) => sameTrack(song, item));
    const saved = previous || trimSong(item);
    const remove = (songs: Track[]) => songs.filter((song) => !sameTrack(song, saved));
    const add = (songs: Track[]) => (songs.some((song) => sameTrack(song, saved)) ? songs : [...songs, saved]);
    setLikedSongs(previous ? remove : add);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        likedSongs: previous ? arrayRemove(saved) : arrayUnion(saved),
      });
      if (active.current) toast.success(previous ? 'Removed from liked songs' : 'Added to liked songs');
    } catch {
      if (active.current) {
        setLikedSongs(previous ? add : remove);
        toast.error('Couldn’t update liked songs. Please try again.');
      }
    } finally {
      pendingLikes.current.delete(key);
    }
  };

  const openNewPlaylist = (songs: Track[], fromQueue = false, collaborative = false, initialName = '') => {
    setNewPlaylistName(initialName);
    setPlaylistDraft({ songs: songs.map(trimSong), fromQueue, collaborative });
  };

  const createPlaylist = async () => {
    const name = newPlaylistName.trim();
    if (!playlistDraft || !name || savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      if (playlistDraft.collaborative) await rooms.create(name, playlistDraft.songs);
      else await addDoc(collection(db, 'users', user.uid, 'playlists'), { name, songs: playlistDraft.songs });
      if (!active.current) return;
      setPlaylistDraft(null);
      setLibraryQuery('');
      toast.success(playlistDraft.fromQueue ? 'Queue saved to your library' : 'Playlist created');
    } catch {
      toast.error('Couldn’t create the playlist. Please try again.');
    } finally {
      setSavingPlaylist(false);
    }
  };

  const addToPlaylist = async (playlistId: string) => {
    if (!songToAdd || savingPlaylist) return;
    const target = userPlaylists.find((p) => p.id === playlistId);
    if (!target) return;
    if (isGroup(target) && target.songs.length >= 200) return toast.error('This playlist already has 200 songs.');
    if (target.songs?.some((song) => sameTrack(song, songToAdd))) {
      toast('Already in this playlist');
      return;
    }
    setSavingPlaylist(true);
    try {
      const ref = playlistRef(user.uid, target);
      const clean = trimSong(songToAdd);
      await updateDoc(ref, { songs: arrayUnion(clean) });
      toast.success('Added to Playlist');
      setSongToAdd(null);
    } catch {
      toast.error('Couldn’t add the song. Please try again.');
    } finally {
      setSavingPlaylist(false);
    }
  };

  const deletePlaylist = async (pl: Playlist) => {
    if (savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      await deleteDoc(playlistRef(user.uid, pl));
      setDeleteTarget(null);
      setLibraryQuery('');
      toast.success('Playlist deleted');
      exitPlaylist();
    } catch {
      toast.error('Couldn’t delete the playlist');
    } finally {
      setSavingPlaylist(false);
    }
  };
  const removeFromPlaylist = async (custom: Playlist, song: Track, index: number) => {
    if (!custom || savingPlaylist) return;
    const ref = playlistRef(user.uid, custom);
    setSavingPlaylist(true);
    try {
      // arrayRemove would remove every identical entry from a saved queue.
      const removed = await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(ref);
        const songs = withoutOccurrence(snapshot.data()?.songs, index, song);
        if (!songs) return false;
        transaction.update(ref, { songs });
        return true;
      });
      if (removed) toast.success('Removed from playlist');
      else toast('The playlist changed. Check the song and try again.');
    } catch {
      toast.error('Couldn’t remove the song');
    } finally {
      setSavingPlaylist(false);
    }
  };

  const exitPlaylist = () => {
    setLibTab('playlists');
    onDeleted();
  };
  async function saveImport(name: string, tracks: Track[]) {
    await addDoc(collection(db, 'users', user.uid, 'playlists'), { name, songs: tracks.map(trimSong) });
    setLibraryQuery('');
    setLibTab('playlists');
    toast.success('Playlist imported');
  }
  return {
    rooms,
    userPlaylists,
    importing,
    setImporting,
    playlistDraft,
    setPlaylistDraft,
    savingPlaylist,
    deleteTarget,
    setDeleteTarget,
    songToAdd,
    setSongToAdd,
    newPlaylistName,
    setNewPlaylistName,
    libTab,
    setLibTab,
    libraryQuery,
    setLibraryQuery,
    isLiked,
    toggleLike,
    openNewPlaylist,
    createPlaylist,
    addToPlaylist,
    deletePlaylist,
    removeFromPlaylist,
    exitPlaylist,
    saveImport,
  };
}
export type CollectionActions = ReturnType<typeof useCollectionActions>;
