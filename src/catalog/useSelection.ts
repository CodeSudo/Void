import { catalogList } from './catalog';
import type { User } from 'firebase/auth';
import { type Artwork, type CatalogItem, type TrackId, type Track, type Playlist } from '../domain/music';
import { useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { APIs } from './api';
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
  const request = useRef<AbortController>();
  const [failed, setFailed] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const startSelection = (item: CatalogItem | null) => {
    request.current?.abort();
    request.current = new AbortController();
    setFailed(false);
    setSelectedItem(item);
    setCatalogSongs([]);
    setMoodPlaylists([]);
    setLoading(false);
    return request.current.signal;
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
    const signal = startSelection({ ...item, type: itemType });
    const mood = itemType === 'mood';
    setTab(mood ? 'mood' : 'details');
    setLoading(true);
    try {
      if (mood) {
        const playlists = await APIs.saavn.section('playlists', item.query ?? item.name, signal);
        if (!signal.aborted) setMoodPlaylists(playlists);
      } else {
        const songs = await APIs.saavn.collection(itemType === 'album' ? 'albums' : 'playlists', item.id, signal);
        if (!signal.aborted)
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
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (!signal.aborted) setLoading(false);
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
        id = (await APIs.saavn.section('artists', ref.name))[0]?.id;
      }
      if (!id) throw new Error('not found');
      const d = await APIs.saavn.artist(id);
      if (token !== artistRequest.current) return;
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
    failed,
    retry: () => {
      if (selectedItem) void handleCardClick(selectedItem);
    },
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
