import { trackKey } from '../domain/tracks';
import { providers, trackList, type Provider, type Track } from '../domain/music';
import { catalogList, fetchResults, list, searchCatalog, type Catalog, type SearchResults } from './catalog';
import { matchesFilters, mixQuery, moods, type MixFilters } from './mixFilters';

export type SearchSource = Provider | 'all';
// A second spelling supplements the user's exact query. Source identities keep
// alternate versions distinct, and each catalog ID occurs at most once per section.
export async function searchSpellings(
  term: string,
  alternate: string,
  lookup: (q: string) => Promise<Combined>,
): Promise<Combined> {
  if (!alternate || alternate === term) return lookup(term);
  const replies = await Promise.allSettled([lookup(term), lookup(alternate)]);
  const valid = replies.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!valid.length) throw Error('Search unavailable');
  if (valid.length === 1) return valid[0];
  const result: Combined = { missing: valid[0].missing.filter((key) => valid[1].missing.includes(key)) };
  for (const section of ['songs', 'albums', 'artists', 'playlists'] as const) {
    const seen = new Set<string>();
    result[section] = valid
      .flatMap((v) => v[section] ?? [])
      .filter((item) => {
        const id = trackKey(item);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
  }
  return result;
}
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
      const songs = (filters ? catalogList(result.songs) : trackList(result.songs)).filter(
        (s) => !filters || matchesFilters(s, filters),
      );
      const data = {
        ...result,
        songs,
        missing: (result.missing || []).map((section) => provider + ':' + section),
      };
      if (selected.length > 1 && !signal.aborted) onPartial?.(data);
      return data;
    }),
  );
  if (responses.every((r) => r.status === 'rejected')) throw Error('Search unavailable');
  const result: Combined = { missing: [] };
  const ranked: Track[][] = [];
  responses.forEach((r, i) => {
    if (r.status === 'rejected') result.missing.push(selected[i]);
    else {
      const { songs, missing, ...sections } = r.value;
      Object.assign(result, sections);
      ranked.push(songs);
      result.missing.push(...missing);
    }
  });
  // Keep each catalog's relevance order. A strong second-catalog match should
  // be near the top even when the first catalog returns a full page.
  result.songs = [];
  for (let rank = 0; rank < Math.max(...ranked.map((list) => list.length)); rank++) {
    for (const list of ranked) if (list[rank]) result.songs.push(list[rank]);
  }
  return result;
}
