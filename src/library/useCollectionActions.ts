import { newTracks, occurrences, type Change } from '../offline/changes';
import { savePersonal, appendPersonal, deletePersonal, removePartSong } from './playlistStorage';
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
} from 'firebase/firestore';
import { sameTrack } from '../domain/tracks';
import { withoutOccurrence } from './library';
import { trimSong } from '../domain/userdata';
import { useGroups, playlistRef } from './Groups';
import type { Account } from '../account/useAccountLibrary';

type LibraryTab =
  'device' | 'pinned' | 'smart' | 'hidden' | 'playlists' | 'liked' | 'recent' | 'artists' | 'recap' | 'stats';

export function useCollectionActions(
  user: Pick<User, 'uid'>,
  account: Account,
  active: React.RefObject<boolean>,
  onDeleted: () => void,
) {
  const { likedSongs, setLikedSongs, userPlaylists: personalLists } = account;
  const rooms = useGroups(user.uid);
  const { device } = account;
  const queueChange = async (change: Change) => {
    if (!device.enabled || !device.loaded) {
      toast.error('Enable offline library storage in Settings and wait for it to load.');
      return false;
    }
    try {
      await device.enqueue(change);
      if (active.current) toast.success('Saved on this device. Will sync when connected.');
      return true;
    } catch {
      if (active.current) toast.error('Couldn’t save this edit. Check your device storage.');
      return false;
    }
  };
  const userPlaylists = useMemo(() => [...rooms.groups, ...personalLists], [rooms.groups, personalLists]);
  const [importing, setImporting] = useState(false);

  const [playlistDraft, setPlaylistDraft] = useState<{
    songs: Track[];
    fromQueue: boolean;
    collaborative: boolean;
  } | null>(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null);
  const [songsToAdd, setSongsToAdd] = useState<Track[] | null>(null);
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
    if (device.queueEdits) {
      try {
        await queueChange({ kind: 'like', track: saved, liked: !previous });
      } finally {
        pendingLikes.current.delete(key);
      }
      return;
    }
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
      if (playlistDraft.collaborative && !device.online)
        return toast.error('Connect to create a collaborative playlist.');
      if (!playlistDraft.collaborative && device.queueEdits) {
        const id = doc(collection(db, 'users', user.uid, 'playlists')).id;
        if (!(await queueChange({ kind: 'create', id, name, songs: playlistDraft.songs }))) return;
        setPlaylistDraft(null);
        setLibraryQuery('');
        setLibTab('playlists');
        return;
      }
      if (playlistDraft.collaborative) await rooms.create(name, playlistDraft.songs);
      else await savePersonal(doc(collection(db, 'users', user.uid, 'playlists')), name, playlistDraft.songs);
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
    if (!songsToAdd || savingPlaylist) return;
    const target = userPlaylists.find((p) => p.id === playlistId);
    if (!target) return;
    setSavingPlaylist(true);
    try {
      if (isGroup(target) && !device.online) return toast.error('Connect to edit a collaborative playlist.');
      if (!isGroup(target) && device.queueEdits) {
        const songs = newTracks(target.songs, songsToAdd).map(trimSong);
        if (!songs.length) return toast('Already in this playlist');
        if (await queueChange({ kind: 'add', id: target.id, songs })) setSongsToAdd(null);
        return;
      }
      const ref = playlistRef(user.uid, target);
      const large = !isGroup(target) && (target.parts || target.songs.length + songsToAdd.length > 200);
      const added = large
        ? await appendPersonal(ref, target, songsToAdd)
        : await runTransaction(db, async (tx) => {
            const previous = (await tx.get(ref)).data()?.songs;
            if (!Array.isArray(previous)) throw Error('Missing playlist');
            const fresh = songsToAdd
              .filter((item) => !previous.some((song) => sameTrack(song, item)))
              .map(trimSong);
            if (isGroup(target) && previous.length + fresh.length > 200) return -1;
            if (fresh.length) tx.update(ref, { songs: [...previous, ...fresh] });
            return fresh.length;
          });
      if (added < 0) return toast.error('Collaborative playlists can hold up to 200 songs.');
      if (!added) return toast('Already in this playlist');
      toast.success(added === 1 ? 'Added to Playlist' : added + ' songs added');
      setSongsToAdd(null);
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
      if (!device.online || device.pending.length)
        return toast.error('Connect and finish syncing before deleting a playlist.');
      const ref = playlistRef(user.uid, pl);
      if (isGroup(pl)) await deleteDoc(ref);
      else await deletePersonal(ref);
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
      if (isGroup(custom) && !device.online) return toast.error('Connect to edit a collaborative playlist.');
      if (!isGroup(custom) && device.queueEdits) {
        await queueChange({
          kind: 'remove',
          id: custom.id,
          index,
          track: trimSong(song),
          occurrences: occurrences(custom.songs, song),
        });
        return;
      }
      // arrayRemove would remove every identical entry from a saved queue.
      const removed = custom.parts
        ? await removePartSong(ref, custom, song, index)
        : await runTransaction(db, async (transaction) => {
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
  async function saveImport(id: string, name: string, tracks: Track[], progress: (percent: number) => void) {
    await savePersonal(doc(db, 'users', user.uid, 'playlists', id), name, tracks, progress);
    if (!active.current) return;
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
    songsToAdd,
    setSongsToAdd,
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
