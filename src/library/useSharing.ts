import { markCopies } from './noteKeys';
import type { User } from 'firebase/auth';
import { trackList, type Playlist } from '../domain/music';
import { useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, addDoc, deleteField } from 'firebase/firestore';
import { parseShareHash, shareUrl, toShareDoc, trimSong } from '../domain/userdata';
import type { Selection } from '../catalog/useSelection';

interface Share {
  id: string;
  plId: string;
  name: string;
  url: string;
}

export function useSharing(user: Pick<User, 'uid'>, userPlaylists: Playlist[], selection: Selection) {
  const { selectedItem, detailsSongs, openLocal } = selection;
  const pendingShare = useRef(parseShareHash(window.location.hash));
  const [sharing, setSharing] = useState(false);
  const [shareModal, setShareModal] = useState<Share | null>(null);
  const sharePlaylist = async (pl: Playlist) => {
    if (sharing) return;
    setSharing(true);
    try {
      const fresh = userPlaylists.find((p) => p.id === pl.id) || pl;
      const data = toShareDoc(user.uid, fresh.name, detailsSongs);
      let id = fresh.shareId;
      if (id) await setDoc(doc(db, 'shares', id), data);
      else {
        const ref = await addDoc(collection(db, 'shares'), data);
        id = ref.id;
        await updateDoc(doc(db, `users/${user.uid}/playlists/${pl.id}`), { shareId: id });
      }
      setShareModal({ id, plId: pl.id, name: fresh.name, url: shareUrl(window.location, id) });
    } catch {
      toast.error('Couldn’t create the link. Check your connection and try again.');
    } finally {
      setSharing(false);
    }
  };
  const stopSharing = async (m: Share) => {
    try {
      await deleteDoc(doc(db, 'shares', m.id));
      await updateDoc(doc(db, `users/${user.uid}/playlists/${m.plId}`), { shareId: deleteField() });
      setShareModal(null);
      toast('Sharing stopped. The link no longer works.');
    } catch {
      toast.error('Couldn’t stop sharing. Try again.');
    }
  };
  const copyLink = (url: string) =>
    navigator.clipboard
      ?.writeText(url)
      .then(() => toast.success('Link copied'))
      .catch(() => toast('Select the link and copy it')) || toast('Select the link and copy it');
  const openShared = async (id: string) => {
    pendingShare.current = null;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    try {
      const snap = await getDoc(doc(db, 'shares', id));
      if (!snap.exists()) return toast.error('That shared playlist isn’t available any more.');
      const d = snap.data();

      const songs = trackList(d.songs);
      openLocal({
        id: `share-${id}`,
        name: typeof d.name === 'string' ? d.name : 'Shared playlist',
        image: songs[0]?.image,
        songs,
        shared: true,
      });
    } catch {
      toast.error('Couldn’t open the shared playlist. Check your connection.');
    }
  };
  const saveShared = async () => {
    if (!selectedItem) return;
    try {
      await addDoc(collection(db, `users/${user.uid}/playlists`), {
        name: selectedItem.name,
        songs: markCopies(detailsSongs.map(trimSong)),
      });
      toast.success('Saved to your library');
    } catch {
      toast.error('Couldn’t save the playlist. Try again.');
    }
  };
  useEffect(() => {
    if (user && pendingShare.current) openShared(pendingShare.current);
  }, [user?.uid]);
  useEffect(() => {
    const on = () => {
      const id = parseShareHash(window.location.hash);
      if (id && user) openShared(id);
      else if (id) pendingShare.current = id;
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [user?.uid]);

  return { sharing, shareModal, setShareModal, sharePlaylist, stopSharing, copyLink, saveShared };
}
export type Sharing = ReturnType<typeof useSharing>;
