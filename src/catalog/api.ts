import { isRecord, type CatalogItem, type Track } from '../domain/music';
import { timedRequest } from './catalog';
import { createProviders, resolveRecording } from './providers';

export const APIs = createProviders(
  'https://jio-codesudo.vercel.app/api',
  import.meta.env.VITE_YT_API_BASE?.trim() || (import.meta.env.DEV ? 'http://localhost:3000' : ''),
);

export interface Shelf {
  id: string;
  title: string;
  subtitle: string;
  position: number;
  items: CatalogItem[];
}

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
export async function fetchLaunch(
  langs = ['hindi', 'english'],
  signal?: AbortSignal,
): Promise<{ sections: Shelf[]; error: string }> {
  if (!HOME_URL)
    return {
      sections: [],
      error:
        'VITE_HOME_API isn’t set in this build. Vite bakes it in at build time, so restart the dev server or redeploy after adding it.',
    };
  const request = timedRequest(7000, signal);
  try {
    const res = await fetch(
      `${HOME_URL}${HOME_URL.includes('?') ? '&' : '?'}languages=${encodeURIComponent(langs.join(','))}`,
      { signal: request.signal },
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
    request.close();
  }
}

// Launch tiles have no stream metadata. Never substitute a similarly titled recording.
export function resolveSong(it: CatalogItem, signal?: AbortSignal): Promise<Track | null> {
  const name = [it.name, (it.subtitle || '').split(' - ')[0]].filter(Boolean).join(' ');
  return resolveRecording(APIs, { source: it.source ?? 'saavn', id: String(it.id), name }, signal);
}
