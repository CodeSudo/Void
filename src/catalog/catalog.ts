import type { CatalogItem, Provider, Track } from '../domain/music';

export interface Catalog {
  name: string;
  search(query: string, signal?: AbortSignal): Promise<Track[]>;
}
type Section = 'songs' | 'albums' | 'artists' | 'playlists';
export type SearchResults = Partial<Record<Section, CatalogItem[]>> & { missing?: Section[] };

export async function fetchResults<T>(url: string, options: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('Provider unavailable');
  const data = await response.json();
  if (!data || data.error || data.success === false) throw new Error('Search failed');
  return data;
}

export function list<T>(items: T[] | undefined): T[] {
  if (!Array.isArray(items)) throw new Error('Missing search results');
  return items;
}

export async function searchCatalog(
  provider: Provider,
  query: string,
  signal: AbortSignal,
  { APIs, API_BASE }: { APIs: Record<Provider, Catalog>; API_BASE: string },
): Promise<SearchResults> {
  if (provider !== 'saavn') return { songs: list(await APIs[provider].search(query, signal)) };
  const sections = ['songs', 'albums', 'artists', 'playlists'] as const;
  const responses = await Promise.allSettled(
    sections.map(async (section) => {
      const url = API_BASE + '/search/' + section + '?query=' + encodeURIComponent(query);
      const body = await fetchResults<{ data?: { results?: CatalogItem[] } }>(url, { signal });
      return list(body.data?.results);
    }),
  );
  const result: SearchResults & { missing: Section[] } = { missing: [] };
  responses.forEach((res, i) => {
    if (res.status === 'fulfilled') result[sections[i]] = res.value;
    else result.missing.push(sections[i]);
  });
  if (result.missing.length === sections.length) throw new Error('Search unavailable');
  return result;
}
