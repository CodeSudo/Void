import { isResource, trackList, type CatalogItem, type Provider, type Track } from '../domain/music';

export interface Catalog {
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
  { APIs, API_BASE }: { APIs: Record<Provider, Catalog>; API_BASE: string },
): Promise<SearchResults> {
  if (provider !== 'saavn') return { songs: catalogList(list(await APIs[provider].search(query, signal))) };
  const sections = ['songs', 'albums', 'artists', 'playlists'] as const;
  const responses = await Promise.allSettled(
    sections.map(async (section) => {
      const url = API_BASE + '/search/' + section + '?query=' + encodeURIComponent(query);
      const body = await fetchResults<{ data?: { results?: CatalogItem[] } }>(url, { signal });
      const rows = list(body.data?.results);
      const valid = catalogList(rows);
      if (rows.length && !valid.length) throw Error('No valid results');
      return valid;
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
