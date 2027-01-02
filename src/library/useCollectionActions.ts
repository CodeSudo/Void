import { markCopies } from './noteKeys';
import { commitEdit } from './versions';
import { albumRef } from './albums';
import { replay } from '../offline/replay';
import { newTracks, occurrences, type Change } from '../offline/changes';
import { archivePlaylist, restorePlaylist, type DeletedPlaylist } from './recovery';
import type { PlaylistProfile } from './playlistProfile';
import type { TrackEdits } from './playlistTools';
import { savePersonal, appendPersonal, editPlaylist, updateProfile, removePartSong } from './playlistStorage';
import type { User } from 'firebase/auth';
import { isGroup, type Track, type Playlist } from '../domain/music';
import { trackKey, sameTrack } from '../domain/tracks';
import { useMemo, useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { doc, runTransaction, updateDoc, arrayUnion, arrayRemove, collection } from 'firebase/firestore';
import { withoutOccurrence } from './library';
import { trimSong } from '../domain/userdata';
import { useGroups, playlistRef } from './Groups';
import type { Account } from '../account/useAccountLibrary';

type LibraryTab =
  | 'deleted'
  | 'device'
  | 'pinned'
  | 'smart'
  | 'hidden'
  | 'playlists'
  | 'liked'
  | 'recent'
  | 'made'
  | 'friends'
  | 'albums'
  | 'artists'
  | 'recap'
  | 'stats';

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

  const likedKeys = useMemo(() => new Set(likedSongs.map(trackKey)), [likedSongs]);
  const isLiked = (song: Track) => likedKeys.has(trackKey(song));

  const [savingAlbum, setSavingAlbum] = useState(false);
  const hasAlbum = (item: Track) => account.albums.some((album) => album.id === String(item.id));
  const toggleAlbum = async (item: Track) => {
    if (savingAlbum) return;
    const change = { kind: 'album', album: albumRef(item), saved: !hasAlbum(item) } as const;
    setSavingAlbum(true);
    try {
      if (device.queueEdits) await queueChange(change);
      else {
        await replay(db, user.uid, change);
        if (active.current) toast.success(change.saved ? 'Album saved to Library' : 'Album removed from Library');
      }
    } catch {
      if (active.current) toast.error('Couldn’t update your albums. Please try again.');
    } finally {
      if (active.current) setSavingAlbum(false);
    }
  };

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
            const data = (await tx.get(ref)).data();
            const previous = data?.deletedAt ? null : data?.songs;
            if (!Array.isArray(previous)) throw Error('Missing playlist');
            const fresh = songsToAdd
              .filter((item) => !previous.some((song) => sameTrack(song, item)))
              .map(trimSong);
            if (isGroup(target) && previous.length + fresh.length > 200) return -1;
            if (fresh.length && data)
              commitEdit(tx, ref, data, { songs: [...previous, ...fresh] }, 'Before adding songs');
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
      await archivePlaylist(ref, pl, user.uid);
      setDeleteTarget(null);
      setLibraryQuery('');
      toast.success('Moved to Recently deleted');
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
            if (snapshot.data()?.deletedAt) return false;
            const songs = withoutOccurrence(markCopies(snapshot.data()?.songs ?? []), index, song);
            if (!songs) return false;
            commitEdit(transaction, ref, snapshot.data()!, { songs }, 'Before removing a song');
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

  async function saveReviewed(action: () => Promise<boolean>, success: string) {
    if (savingPlaylist) return false;
    if (device.queueEdits || !device.loaded) {
      toast.error('Connect and finish syncing before changing this playlist.');
      return false;
    }
    setSavingPlaylist(true);
    try {
      const ok = await action();
      if (ok) toast.success(success);
      else toast.error('The playlist changed or expired. Reopen it to review.');
      return ok;
    } catch {
      toast.error('Couldn’t save this change. Check your connection and try again.');
      return false;
    } finally {
      setSavingPlaylist(false);
    }
  }
  const applyEdits = (list: Playlist, edits: TrackEdits) =>
    saveReviewed(
      () => editPlaylist(playlistRef(user.uid, list), list, edits),
      edits.size === 1 ? 'Playlist updated' : edits.size + ' songs updated',
    );
  const customize = (list: Playlist, profile: PlaylistProfile) =>
    saveReviewed(() => updateProfile(playlistRef(user.uid, list), list, profile), 'Playlist updated');
  const restore = (item: DeletedPlaylist) =>
    saveReviewed(
      () => restorePlaylist(doc(db, 'users', user.uid, 'playlists', item.id), item.deletedAt),
      'Restored to Playlists',
    );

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
    savingAlbum,
    hasAlbum,
    toggleAlbum,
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
    applyEdits,
    customize,
    restore,
    canEdit: device.loaded && !device.queueEdits,
    exitPlaylist,
    saveImport,
  };
}
export type CollectionActions = ReturnType<typeof useCollectionActions>;
