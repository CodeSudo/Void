import { trackList, type CatalogItem } from '../domain/music';
import { credit } from '../domain/tracks';
import { imageUrl } from '../domain/userdata';

export interface SavedAlbum extends CatalogItem {
  type: 'album';
  id: string;
}

// Save the album reference, never the current track payload or temporary playback links.
export function albumRef(album: CatalogItem): SavedAlbum {
  const image = imageUrl(album.image);
  return {
    type: 'album',
    id: String(album.id),
    name: album.name.slice(0, 200),
    primaryArtists: credit(album).slice(0, 160),
    year: String(album.year ?? '').slice(0, 4),
    image: typeof image === 'string' && /^https?:\/\//.test(image) && image.length <= 500 ? image : '',
  };
}

export function readAlbums(raw: unknown): SavedAlbum[] {
  const ids = new Set<string>();
  return trackList(raw).flatMap((item) => {
    const id = String(item.id);
    if (!id.trim() || !item.name.trim() || ids.has(id)) return [];
    ids.add(id);
    return [albumRef(item)];
  });
}
export function changeAlbum(albums: SavedAlbum[], album: SavedAlbum, saved: boolean) {
  if (!saved) return albums.filter((entry) => entry.id !== album.id);
  return albums.some((entry) => entry.id === album.id) ? albums : [album, ...albums];
}
