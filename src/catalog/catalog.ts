import { isResource, trackList, type CatalogItem, type Provider, type Track, type TrackId } from '../domain/music';

export type Section = 'songs' | 'albums' | 'artists' | 'playlists';
export type SearchResults = Partial<Record<Section, CatalogItem[]>> & { missing?: Section[] };

export interface Catalog {
  available: boolean;
  search(query: string, signal?: AbortSignal): Promise<Track[]>;
  lookup?(id: string, signal?: AbortSignal): Promise<Track | null>;
  section?(
    type: Section,
    query: string,
    signal?: AbortSignal,
    limit?: number,
    timeout?: number,
  ): Promise<CatalogItem[]>;
  collection?(type: 'albums' | 'playlists', id: TrackId, signal?: AbortSignal, limit?: number): Promise<Track[]>;
}

export type Catalogs = Record<Provider, Catalog>;

// Combine caller cancellation and a timeout, including on browsers without AbortSignal.any.
export function timedRequest(ms: number, parent?: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (parent?.aborted) cancel();
  else parent?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, ms);
  return {
    signal: controller.signal,
    close: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', cancel);
    },
  };
}

export class CatalogError extends Error {
  constructor(readonly reason: 'unavailable' | 'network' | 'invalid' | 'timeout') {
    super('Catalog request failed (' + reason + ')');
  }
}

export async function fetchResults<T>(url: string, signal?: AbortSignal, timeout = 8000): Promise<T> {
  const request = timedRequest(timeout, signal);
  try {
    request.signal.throwIfAborted();
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) throw new CatalogError('unavailable');
    const data = await response.json();
    request.signal.throwIfAborted();
    if (!data || data.error || data.success === false) throw new CatalogError('invalid');
    return data;
  } catch (error) {
    signal?.throwIfAborted();
    if (request.signal.aborted) throw new CatalogError('timeout');
    if (error instanceof CatalogError) throw error;
    throw new CatalogError(error instanceof SyntaxError ? 'invalid' : 'network');
  } finally {
    request.close();
  }
}

export function list<T>(items: T[] | undefined): T[] {
  if (!Array.isArray(items)) throw new CatalogError('invalid');
  return items;
}

// Catalog payloads can mix valid rows with incomplete or unsupported entries.
// Keep optional display fields as text or numbers so a bad row cannot break a page.
export function catalogList(input: unknown): CatalogItem[] {
  return trackList(input)
    .filter((item) => String(item.id).trim() && item.name.trim())
    .map((item) => {
      const { year, language, image, contributors, ...rest } = item;
      const cleaned: CatalogItem = { ...rest };
      if (typeof year === 'string' || typeof year === 'number') cleaned.year = year;
      if (typeof language === 'string') cleaned.language = language;
      if (typeof image === 'string') cleaned.image = image;
      else if (Array.isArray(image)) cleaned.image = image.filter(isResource);
      if (Array.isArray(contributors))
        cleaned.contributors = contributors.filter((c) => c && typeof c.name === 'string');
      return cleaned;
    });
}

export async function searchCatalog(
  provider: Provider,
  query: string,
  signal: AbortSignal,
  catalogs: Catalogs,
): Promise<SearchResults> {
  const catalog = catalogs[provider];
  const section = catalog.section;
  if (!section) return { songs: catalogList(list(await catalog.search(query, signal))) };
  const sections = ['songs', 'albums', 'artists', 'playlists'] as const;
  const responses = await Promise.allSettled(sections.map((type) => section(type, query, signal)));
  signal?.throwIfAborted();
  const result: SearchResults & { missing: Section[] } = { missing: [] };
  responses.forEach((res, i) => {
    if (res.status === 'fulfilled') result[sections[i]] = res.value;
    else result.missing.push(sections[i]);
  });
  if (result.missing.length === sections.length) throw new CatalogError('unavailable');
  return result;
}
