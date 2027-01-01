import { catalogList } from './catalog';
import type { User } from 'firebase/auth';
import { type Artwork, type CatalogItem, type TrackId, type Track, type Playlist } from '../domain/music';
import { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { API_BASE, fetchJson } from './api';
import { decode, getName } from '../domain/display';
import { artistIdOf, firstArtistName, imageUrl } from '../domain/userdata';
import type { Player } from '../player/usePlayer';
import type { Account } from '../account/useAccountLibrary';
import type { Tab } from '../app/types';

interface ArtistRef {
  id: TrackId;
  name: string;
  image?: Artwork;
}
type ArtistPage = ArtistRef &
  (
    | { status: 'loading' | 'error' }
    | {
        status: 'ready';
        followers: number;
        verified: boolean;
        songs: Track[];
        albums: CatalogItem[];
        singles: CatalogItem[];
        similar: CatalogItem[];
      }
  );

export function useSelection(
  user: Pick<User, 'uid'>,
  account: Account,
  userPlaylists: Playlist[],
  playSong: Player['playSong'],
  setTab: (tab: Tab) => void,
) {
  const { followed, setFollowed } = account;
  const request = useRef(0);
  const startSelection = (item: CatalogItem | null) => {
    request.current++;
    setSelectedItem(item);
    setCatalogSongs([]);
    setMoodPlaylists([]);
    setLoading(false);
    return request.current;
  };
  const openLocal = (item: CatalogItem) => {
    startSelection(item);
    setTab('details');
  };
  const [loading, setLoading] = useState(false);

  const [moodPlaylists, setMoodPlaylists] = useState<CatalogItem[]>([]);

  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [catalogSongs, setCatalogSongs] = useState<Track[]>([]);
  const custom = selectedItem?.custom ? userPlaylists.find((p) => p.id === selectedItem.id) : null;
  const detailsSongs = selectedItem?.custom
    ? custom?.songs || []
    : selectedItem?.mix || selectedItem?.shared
      ? selectedItem.songs || []
      : catalogSongs;

  const handleCardClick = async (item: CatalogItem, type?: string) => {
    const itemType = type || item.type;
    if (itemType === 'artist') return openArtist({ id: item.id, name: getName(item), image: item.image });
    if (itemType === 'song') {
      playSong([item], 0);
      return;
    }
    if (itemType === 'playlist_custom') return openLocal({ ...item, custom: true });
    const id = startSelection(itemType === 'album' ? { ...item, type: 'album' } : item);
    const mood = itemType === 'mood';
    setTab(mood ? 'mood' : 'details');
    setLoading(true);
    const path = mood
      ? 'search/playlists?query=' + encodeURIComponent(item.query ?? item.name)
      : (itemType === 'album' ? 'albums' : 'playlists') + '?id=' + encodeURIComponent(item.id);
    const res = await fetchJson(API_BASE + '/' + path, 12000);
    if (request.current !== id) return;
    setLoading(false);
    if (mood) setMoodPlaylists(catalogList(res.data?.results));
    else if (res.success) {
      const songs = catalogList(res.data?.songs ?? res.data?.topSongs);
      setCatalogSongs(
        itemType === 'album'
          ? songs.map((song) => ({
              ...song,
              album: song.album || { id: item.id, name: item.name },
              albumId: item.id,
            }))
          : songs,
      );
    }
  };
  const artistRequest = useRef(0);
  const [artist, setArtist] = useState<ArtistPage | null>(null);
  const isFollowing = (id: TrackId) => followed.some((a) => String(a.id) === String(id));
  const openArtist = async (ref: ArtistRef) => {
    const token = ++artistRequest.current;
    setTab('artist');
    setArtist({ status: 'loading', id: ref.id, name: ref.name, image: ref.image });
    try {
      let id: TrackId | undefined = ref.id;
      if (!id) {
        const r = await fetchJson(`${API_BASE}/search/artists?query=${encodeURIComponent(ref.name)}`, 10000);
        id = r?.data?.results?.[0]?.id;
      }
      if (!id) throw new Error('not found');
      const r = await fetchJson(`${API_BASE}/artists?id=${encodeURIComponent(id)}`, 12000);
      if (!r?.success || !r.data) throw new Error('no data');
      if (token !== artistRequest.current) return;
      const d = r.data;
      setArtist({
        status: 'ready',
        id: String(d.id || id),
        name: typeof d.name === 'string' && d.name ? d.name : ref.name,
        image: d.image || ref.image,
        followers: Number(d.followerCount) || Number(d.fanCount) || 0,
        verified: !!d.isVerified,
        songs: catalogList(d.topSongs),
        albums: catalogList(d.topAlbums),
        singles: catalogList(d.singles),
        similar: catalogList(d.similarArtists),
      });
    } catch {
      if (token === artistRequest.current)
        setArtist((a) => ({ ...(a || {}), status: 'error', id: ref.id, name: ref.name, image: ref.image }));
    }
  };
  const openArtistOf = (song: Track) => {
    const id = artistIdOf(song),
      name = firstArtistName(song);
    if (id || name) openArtist({ id, name, image: null });
  };
  const toggleFollow = async (a: ArtistRef) => {
    const ref = doc(db, 'users', user.uid),
      before = followed;
    try {
      if (isFollowing(a.id)) {
        const cur = followed.find((x) => String(x.id) === String(a.id));
        setFollowed(followed.filter((x) => String(x.id) !== String(a.id)));
        await updateDoc(ref, { followedArtists: arrayRemove(cur) });
        toast(`Unfollowed ${decode(a.name)}`);
      } else {
        const entry = { id: String(a.id), name: a.name, image: imageUrl(a.image) };
        setFollowed([...followed, entry]);
        await updateDoc(ref, { followedArtists: arrayUnion(entry) });
        toast.success(`Following ${decode(a.name)}`);
      }
    } catch {
      setFollowed(before);
      toast.error('Couldn’t update your follows. Try again.');
    }
  };

  return {
    loading,
    selectedItem,
    clear: () => startSelection(null),
    openLocal,
    custom,
    detailsSongs,
    moodPlaylists,
    handleCardClick,
    artist,
    isFollowing,
    toggleFollow,
    openArtist,
    openArtistOf,
  };
}
export type Selection = ReturnType<typeof useSelection>;
