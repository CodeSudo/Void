import { songMetadata } from '../domain/metadata';
import { artistIdOf } from '../domain/userdata';
import {
  isRecord,
  isTrack,
  type CatalogItem,
  type Credits,
  type Resource,
  type Track,
  type TrackId,
} from '../domain/music';
import { credit, sameTrack, unavailable } from '../domain/tracks';
import { findExact, type SongRef } from '../domain/invites';
import { catalogList, CatalogError, fetchResults, list, type Catalogs, type Section } from './catalog';

interface Video extends Credits {
  videoId: string;
  name?: string;
  title?: string;
  thumbnails?: Resource[];
  duration?: number;
}
function videoCover(images: Video['thumbnails']) {
  const url = Array.isArray(images) ? images.at(-1)?.url : undefined;
  return typeof url === 'string' ? url.replace(/=w\d+-h\d+.*/, '=w500-h500-l90-rj') : '';
}

interface ArtistDetails extends Partial<CatalogItem> {
  topSongs?: Track[];
  topAlbums?: CatalogItem[];
  singles?: CatalogItem[];
  similarArtists?: CatalogItem[];
  followerCount?: number;
  fanCount?: number;
  isVerified?: boolean;
}

function recordings(rows: unknown) {
  if (!Array.isArray(rows)) throw new CatalogError('invalid');
  const clean = catalogList(rows).filter((item) => !item.source || item.source === 'saavn');
  if (rows.length && !clean.length) throw new CatalogError('invalid');
  return clean;
}

function audioTrack(item: Track): Track {
  return {
    id: item.id,
    name: item.name,
    primaryArtists: credit(item),
    ...songMetadata(item),
    artistId: artistIdOf(item),
    image: item.image,
    downloadUrl: item.downloadUrl,
    duration: item.duration,
    source: 'saavn',
  };
}

export function createProviders(base: string, videoBase: string) {
  const section = async (type: Section, query: string, signal?: AbortSignal, limit?: number, timeout?: number) => {
    const url =
      base + '/search/' + type + '?query=' + encodeURIComponent(query) + (limit ? '&limit=' + limit : '');
    const body = await fetchResults<{ data?: { results?: unknown } }>(url, signal, timeout);
    return recordings(body.data?.results);
  };
  const saavn = {
    available: true,
    section,
    async search(query: string, signal?: AbortSignal) {
      return (await section('songs', query, signal)).map(audioTrack);
    },
    async lookup(id: string, signal?: AbortSignal) {
      const { data } = await fetchResults<{ data?: unknown }>(
        base + '/songs?id=' + encodeURIComponent(id),
        signal,
      );
      const rows = recordings(isTrack(data) ? [data] : isRecord(data) ? data.songs : data);
      const match = rows.find((s) => String(s.id) === id && !unavailable(s));
      return match ? audioTrack(match) : null;
    },
    async collection(type: 'albums' | 'playlists', id: TrackId, signal?: AbortSignal, limit?: number) {
      const url = base + '/' + type + '?id=' + encodeURIComponent(id) + (limit ? '&limit=' + limit : '');
      const { data } = await fetchResults<{ data?: { songs?: unknown; topSongs?: unknown } }>(url, signal, 12000);
      return recordings(data?.songs ?? data?.topSongs);
    },
    async artist(id: TrackId, signal?: AbortSignal, latest = false) {
      const url =
        base +
        '/artists?id=' +
        encodeURIComponent(id) +
        (latest ? '&sortBy=latest&sortOrder=desc&songCount=20&albumCount=8' : '');
      const { data } = await fetchResults<{ data?: ArtistDetails }>(url, signal, 12000);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new CatalogError('invalid');
      return data;
    },
    async lyrics(id: TrackId, signal?: AbortSignal) {
      const { data } = await fetchResults<{ data?: { lyrics?: unknown } }>(
        base + '/lyrics?id=' + encodeURIComponent(id),
        signal,
      );
      return typeof data?.lyrics === 'string' ? data.lyrics.replace(/<br\s*\/?>/g, '\n') : '';
    },
  };
  const youtube = {
    available: Boolean(videoBase),
    async search(query: string, signal?: AbortSignal): Promise<Track[]> {
      if (!videoBase) throw new CatalogError('unavailable');
      const url = videoBase.replace(/\/$/, '') + '/api/stream?query=' + encodeURIComponent(query.slice(0, 200));
      const videos = list(await fetchResults<Video[]>(url, signal));
      const valid = videos.filter(
        (item) =>
          item &&
          typeof item.videoId === 'string' &&
          item.videoId.trim() &&
          ((typeof item.name === 'string' && item.name.trim()) ||
            (typeof item.title === 'string' && item.title.trim())),
      );
      if (videos.length && !valid.length) throw new CatalogError('invalid');
      return valid.map((item) => ({
        id: item.videoId,
        name: typeof item.name === 'string' && item.name.trim() ? item.name : item.title || 'Unknown',
        primaryArtists: credit(item),
        image: [{ url: videoCover(item.thumbnails) }],
        duration: item.duration || 0,
        source: 'youtube',
      }));
    },
  };
  return { saavn, youtube } satisfies Catalogs;
}

// Always resolve against the requested catalog and ID, even during a fallback.
export async function resolveRecording(catalogs: Catalogs, ref: SongRef, signal?: AbortSignal) {
  const catalog = catalogs[ref.source];
  signal?.throwIfAborted();
  if (catalog.lookup) {
    try {
      const exact = await catalog.lookup(ref.id, signal);
      signal?.throwIfAborted();
      if (exact && sameTrack(exact, ref) && !unavailable(exact)) return exact;
    } catch {
      signal?.throwIfAborted();
    }
  }
  return findExact(ref, async () => {
    const results = await catalog.search(ref.name, signal);
    signal?.throwIfAborted();
    return results.filter((song) => !unavailable(song));
  });
}
