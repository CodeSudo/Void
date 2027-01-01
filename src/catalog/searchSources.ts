import { providers, trackList, type Provider, type Track } from '../domain/music';
import { fetchResults, list, searchCatalog, type Catalog, type SearchResults } from './catalog';
import { matchesFilters, mixQuery, moods, type MixFilters } from './mixFilters';

export type SearchSource = Provider | 'all';
type Config = { APIs: Record<Provider, Catalog>; API_BASE: string };
export type Combined = Omit<SearchResults, 'missing'> & { missing: string[] };

async function playlistSongs(query: string, filters: MixFilters, signal: AbortSignal, base: string) {
  const data = await fetchResults<{ data?: { results?: Track[] } }>(
    base + '/search/playlists?query=' + encodeURIComponent(query),
    { signal },
  );
  const mood = moods[filters.mood as keyof typeof moods];
  const candidates = trackList(list(data.data?.results))
    .filter((item) => !mood || mood.test(item.name))
    .slice(0, 2);
  const groups = await Promise.allSettled(
    candidates.map(async (item) => {
      const result = await fetchResults<{ data?: { songs?: Track[] } }>(
        base + '/playlists?id=' + encodeURIComponent(item.id) + '&limit=50',
        { signal },
      );
      return trackList(list(result.data?.songs));
    }),
  );
  if (groups.length && groups.every((r) => r.status === 'rejected')) throw Error('Playlist lookup failed');
  return groups.flatMap((r) => (r.status === 'fulfilled' ? r.value.slice(0, 50) : []));
}

async function searchMix(
  provider: Provider,
  term: string,
  f: MixFilters,
  signal: AbortSignal,
  config: Config,
): Promise<SearchResults> {
  const query = mixQuery(f, term);
  if (provider === 'youtube') {
    // Videos lack verified album, composer, year and language metadata.
    return { songs: list(await config.APIs.youtube.search(query, signal)) };
  }
  const requests = [
    fetchResults<{ data?: { results?: Track[] } }>(
      config.API_BASE + '/search/songs?query=' + encodeURIComponent(query) + '&limit=50',
      { signal },
    ).then((data) => trackList(list(data.data?.results))),
  ];
  // Generic terms work best as playlists. Never broaden a specific keyword search.
  if (!term && (f.mood || f.decade || (!f.movie && !f.composer && !f.singer))) {
    const era = f.decade && (Number(f.decade) < 2000 ? f.decade.slice(-2) : f.decade) + 's';
    const context =
      [f.language, era, f.mood === 'Romantic' ? 'Romance' : f.mood].filter(Boolean).join(' ') || query;
    requests.push(playlistSongs(context, f, signal, config.API_BASE));
  }
  const groups = await Promise.allSettled(requests);
  if (groups.every((r) => r.status === 'rejected')) throw Error('Mix unavailable');
  return {
    songs: groups.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
    missing: groups.flatMap((r, i) =>
      r.status === 'rejected' ? [i ? ('playlists' as const) : ('songs' as const)] : [],
    ),
  };
}

export async function searchSources(
  source: SearchSource,
  term: string,
  signal: AbortSignal,
  config: Config,
  filters?: MixFilters,
  onPartial?: (data: Combined) => void,
): Promise<Combined> {
  const selected = source === 'all' ? providers : [source];
  const responses = await Promise.allSettled(
    selected.map(async (provider) => {
      const result = filters
        ? await searchMix(provider, term, filters, signal, config)
        : await searchCatalog(provider, term, signal, config);
      const songs = trackList(result.songs).filter((s) => !filters || matchesFilters(s, filters));
      const data = {
        ...result,
        songs,
        missing: (result.missing || []).map((section) => config.APIs[provider].name + ' ' + section),
      };
      if (selected.length > 1 && !signal.aborted) onPartial?.(data);
      return data;
    }),
  );
  if (responses.every((r) => r.status === 'rejected')) throw Error('Search unavailable');
  const result: Combined = { songs: [], missing: [] };
  responses.forEach((r, i) => {
    if (r.status === 'rejected') result.missing.push(config.APIs[selected[i]].name);
    else {
      const { songs, missing, ...sections } = r.value;
      Object.assign(result, sections);
      result.songs!.push(...songs);
      result.missing.push(...missing);
    }
  });
  return result;
}
