import { artistIdOf } from '../domain/userdata';
import {
  isRecord,
  type CatalogItem,
  type Credits,
  type Resource,
  type Track,
  type TrackId,
} from '../domain/music';
import { credit } from '../domain/tracks';
import { fetchResults, list } from './catalog';

interface AppleTrack {
  trackId: TrackId;
  trackName: string;
  artistName: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}
interface SoundCloudTrack {
  id: TrackId;
  streamable: boolean;
  title: string;
  user?: { username: string };
  artwork_url?: string;
  duration: number;
}
interface QobuzTrack {
  id: TrackId;
  title: string;
  performer?: { name: string };
  album?: { image?: { large: string } };
  previewUrl?: string;
  duration?: number;
}
interface Video extends Credits {
  videoId: string;
  name?: string;
  title?: string;
  thumbnails?: Resource[];
  duration?: number;
}
export interface Shelf {
  id: string;
  title: string;
  subtitle: string;
  position: number;
  items: CatalogItem[];
}
export interface CatalogResponse {
  success?: boolean;
  data?: Partial<CatalogItem> & {
    results?: CatalogItem[];
    topSongs?: Track[];
    topAlbums?: CatalogItem[];
    singles?: CatalogItem[];
    similarArtists?: CatalogItem[];
    followerCount?: number;
    fanCount?: number;
    isVerified?: boolean;
  };
}
export const API_BASE = 'https://jio-codesudo.vercel.app/api';

// --- MULTI-SOURCE API ENGINE ---
export const APIs = {
  saavn: {
    name: 'JioSaavn',
    search: async (query: string, signal?: AbortSignal): Promise<Track[]> => {
      const data = await fetchResults<{ data?: { results?: Track[] } }>(
        `${API_BASE}/search/songs?query=${encodeURIComponent(query)}`,
        { signal },
      );
      return list(data.data?.results).map((item) => ({
        id: item.id,
        name: item.name,
        primaryArtists: credit(item),
        artistId: artistIdOf(item),
        image: item.image,
        downloadUrl: item.downloadUrl,
        duration: item.duration,
        source: 'saavn',
      }));
    },
  },
  itunes: {
    name: 'Apple Music',
    search: async (query: string, signal?: AbortSignal): Promise<Track[]> => {
      const data = await fetchResults<{ results: AppleTrack[] }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=25`,
        { signal },
      );
      return list(data.results).map((item) => ({
        id: String(item.trackId),
        name: item.trackName,
        primaryArtists: item.artistName,
        image: [{ url: item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '500x500bb') : '' }],
        downloadUrl: item.previewUrl ? [{ url: item.previewUrl, quality: 'preview' }] : [],
        duration: Math.floor((item.trackTimeMillis || 0) / 1000),
        source: 'itunes',
      }));
    },
  },
  soundcloud: {
    name: 'SoundCloud',
    token: null as string | null,
    clientId: import.meta.env.VITE_SOUNDCLOUD_CLIENT_ID,
    clientSecret: import.meta.env.VITE_SOUNDCLOUD_CLIENT_SECRET,

    auth: async function (signal?: AbortSignal): Promise<string> {
      if (this.token) return this.token;
      if (!this.clientId || !this.clientSecret) throw new Error('SoundCloud unavailable');
      const data = await fetchResults<{ access_token: string }>('https://api.soundcloud.com/oauth2/token', {
        signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: this.clientId,
          client_secret: this.clientSecret,
        }),
      });
      if (!data.access_token) throw new Error('SoundCloud unavailable');
      this.token = data.access_token;
      return this.token;
    },

    search: async function (query: string, signal?: AbortSignal): Promise<Track[]> {
      const token = await this.auth(signal);
      const data = await fetchResults<SoundCloudTrack[]>(
        `https://api.soundcloud.com/tracks?q=${encodeURIComponent(query)}&limit=25`,
        {
          signal,
          headers: { Authorization: `OAuth ${token}` },
        },
      );

      return list(data)
        .filter((item) => item.streamable)
        .map((item) => ({
          id: item.id,
          name: item.title,
          primaryArtists: item.user?.username || 'Unknown Artist',
          image: [
            {
              url: item.artwork_url
                ? item.artwork_url.replace('large', 't500x500')
                : 'https://via.placeholder.com/150',
            },
          ],
          duration: Math.floor(item.duration / 1000),
          source: 'soundcloud',
        }));
    },

    getStreamUrl: async function (id: TrackId) {
      const token = await this.auth();
      const res = await fetch(`https://api.soundcloud.com/tracks/${id}/stream`, {
        headers: { Authorization: `OAuth ${token}` },
      });
      return res.url;
    },
  },
  qobuz: {
    name: 'Qobuz',
    userId: import.meta.env.VITE_QOBUZ_USER_ID,
    token: import.meta.env.VITE_QOBUZ_TOKEN,

    search: async function (query: string, signal?: AbortSignal): Promise<Track[]> {
      if (!this.token || !this.userId) throw new Error('Qobuz unavailable');
      const data = await fetchResults<{ tracks?: { items: QobuzTrack[] } }>(
        `https://www.qobuz.com/api.json/0.2/catalog/search?query=${encodeURIComponent(query)}&limit=25`,
        {
          signal,
          headers: {
            'X-User-Auth-Token': this.token,
            'X-User-Id': this.userId,
          },
        },
      );

      return list(data.tracks?.items).map((item) => ({
        id: String(item.id),
        name: item.title,
        primaryArtists: item.performer?.name || 'Unknown Artist',
        image: [{ url: item.album?.image?.large || 'https://via.placeholder.com/150' }],
        downloadUrl: item.previewUrl ? [{ url: item.previewUrl, quality: 'preview' }] : [],
        duration: item.duration || 0,
        source: 'qobuz',
      }));
    },
  },
  youtube: {
    name: 'YouTube',
    apiBase: import.meta.env.VITE_YT_API_BASE || 'http://localhost:3000',

    search: async function (query: string, signal?: AbortSignal): Promise<Track[]> {
      const base = this.apiBase.replace(/\/$/, '');
      const data = await fetchResults<Video[]>(`${base}/api/stream?query=${encodeURIComponent(query)}`, {
        signal,
      });
      return list(data).map((item) => ({
        id: item.videoId,
        name: item.name || item.title || 'Unknown',
        primaryArtists: credit(item),
        image: [{ url: item.thumbnails?.at(-1)?.url?.replace(/=w\d+-h\d+.*/, '=w500-h500-l90-rj') || '' }],
        duration: item.duration || 0,
        source: 'youtube',
      }));
    },
  },
};

export const MOODS = [
  { id: 'm1', name: 'Party', color: '#e57373', query: 'Party Hits' },
  { id: 'm2', name: 'Romance', color: '#f06292', query: 'Love Songs' },
  { id: 'm3', name: 'Sad', color: '#ba68c8', query: 'Sad Songs' },
  { id: 'm4', name: 'Workout', color: '#ffb74d', query: 'Gym Motivation' },
  { id: 'm5', name: 'Chill', color: '#4db6ac', query: 'Chill Lo-Fi' },
  { id: 'm6', name: 'Retro', color: '#7986cb', query: 'Retro Classics' },
];

// ---------- JioSaavn home feed (webapi.getLaunchData) ----------
// Dev: Vite proxies /saavn-launch to jiosaavn.com (see vite.config.ts). Production: set VITE_HOME_API to api/home.js once deployed.
const HOME_URL = import.meta.env.VITE_HOME_API || (import.meta.env.DEV ? '/saavn-launch' : '');
const SKIP = new Set(['modules', 'history', 'greeting', 'discover', 'browse_discover']);
const nice = (k: string) =>
  k.startsWith('promo') ? 'Featured' : k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const toItem = (x: unknown): CatalogItem | null => {
  if (!isRecord(x) || !x.id || !(x.title || x.name)) return null;
  const title = String(x.title || x.name);
  return {
    id: String(x.id),
    type: String(x.type || 'playlist'),
    name: title,
    title,
    subtitle: String(x.subtitle || x.header_desc || ''),
    image: [{ quality: '500x500', url: String(x.image || '').replace(/\d+x\d+(?=\.\w+$)/, '500x500') }],
    language: String(x.language || ''),
    year: String(x.year || ''),
  };
};

// Turns the raw launch data into [{ id, title, subtitle, position, items }] in JioSaavn's own section order.
export function normalizeLaunch(json: unknown): Shelf[] {
  if (!isRecord(json)) return [];
  const raw = isRecord(json.data) && !json.modules ? json.data : json;
  const meta = isRecord(raw.modules) ? raw.modules : {};
  const shelves: Shelf[] = [];
  for (const [id, value] of Object.entries(raw)) {
    if (SKIP.has(id) || !Array.isArray(value)) continue;
    const items = value.map(toItem).filter((item) => item !== null);
    if (!items.length) continue;
    const section = meta[id];
    const info = isRecord(section) ? section : {};
    shelves.push({
      id,
      items,
      title: String(info.title || nice(id)),
      subtitle: String(info.subtitle || ''),
      position: Number(info.position ?? 99),
    });
  }
  return shelves.sort((a, b) => a.position - b.position);
}

// Returns { sections, error }. `error` is a short, readable reason whenever the live feed couldn't be used.
export async function fetchLaunch(langs = ['hindi', 'english']): Promise<{ sections: Shelf[]; error: string }> {
  if (!HOME_URL)
    return {
      sections: [],
      error:
        'VITE_HOME_API isn’t set in this build. Vite bakes it in at build time, so restart the dev server or redeploy after adding it.',
    };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(
      `${HOME_URL}${HOME_URL.includes('?') ? '&' : '?'}languages=${encodeURIComponent(langs.join(','))}`,
      { signal: ctrl.signal },
    );
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      const hint =
        res.status === 401 || res.status === 403
          ? ' Vercel deployment protection may be blocking it.'
          : res.status === 404
            ? ' The URL should end in /api/home.'
            : '';
      return {
        sections: [],
        error: body?.error || `The proxy answered HTTP ${res.status}${body ? '' : ' without JSON'}.${hint}`,
      };
    }
    const sections = normalizeLaunch(body);
    const keys =
      Object.keys(body?.data || body)
        .slice(0, 8)
        .join(', ') || 'none';
    return {
      sections,
      error: sections.length ? '' : `The feed loaded but had no sections I recognise (keys: ${keys}).`,
    };
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    return {
      sections: [],
      error:
        err.name === 'AbortError'
          ? 'The proxy took too long to answer.'
          : `Couldn’t reach the proxy (${err.message}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}

// Home-feed songs carry no stream URL, so look the song up (by id, then by title) to get a playable one.
export async function resolveSong(it: CatalogItem): Promise<Track | null> {
  try {
    const r = await fetch(`${API_BASE}/songs?id=${encodeURIComponent(it.id)}`).then((x) => x.json());
    const d = Array.isArray(r?.data) ? r.data[0] : r?.data?.songs?.[0] || r?.data;
    if (d?.downloadUrl?.length)
      return {
        id: String(d.id),
        name: d.name,
        primaryArtists: credit(d),
        artistId: String(d.primaryArtistsId || d.artists?.primary?.[0]?.id || '')
          .split(',')[0]
          .trim(),
        image: d.image,
        downloadUrl: d.downloadUrl,
        duration: d.duration,
        source: 'saavn',
      };
  } catch {
    /* fall through to search */
  }
  const found = await APIs.saavn.search(`${it.name} ${(it.subtitle || '').split(' - ')[0]}`);
  return found.find((x) => String(x.id) === it.id) || found[0] || null;
}

// fetch + parse JSON, resolving to {} on any failure or after `ms`, so one slow endpoint can never stall a screen.
export const fetchJson = <T = CatalogResponse>(url: string, ms = 8000): Promise<T | Record<string, never>> =>
  fetch(url, { signal: AbortSignal.timeout(ms) })
    .then((r) => r.json())
    .catch(() => ({}));
